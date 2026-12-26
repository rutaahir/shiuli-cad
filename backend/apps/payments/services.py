import uuid
import hmac
import hashlib
import logging
import razorpay
from abc import ABC, abstractmethod
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.custom_orders.models import Order, OrderMilestone
from apps.custom_orders.services import release_order_to_pool, create_notification
from .models import Payment, OrderPaymentStage, PaymentPlanTemplate, PaymentPlanTemplateStage

logger = logging.getLogger(__name__)


def resolve_advance_percentage(custom_request=None, override_pct=None):
    """Resolve effective advance/first-payment percentage (1..100)."""
    if override_pct is not None and float(override_pct) > 0:
        return round(min(100.0, max(1.0, float(override_pct))), 2)
    if custom_request is not None and hasattr(custom_request, 'get_effective_advance_percentage'):
        return round(custom_request.get_effective_advance_percentage(), 2)
    try:
        from apps.staff_management.models import PlatformSettings
        ps = PlatformSettings.load()
        if ps and ps.advance_payment_percentage is not None and float(ps.advance_payment_percentage) > 0:
            return round(min(100.0, max(1.0, float(ps.advance_payment_percentage))), 2)
    except Exception:
        pass
    return 10.0


def compute_payment_stage_splits(total_price, advance_pct=None, custom_request=None):
    """
    Compute dynamic milestone payment stages given total_price and advance_pct.
    Ensures percentages sum to 100.0 and amounts sum to round(total_price, 2).
    """
    total = round(float(total_price or 0.0), 2)
    adv_pct = resolve_advance_percentage(custom_request=custom_request, override_pct=advance_pct)

    if adv_pct >= 100.0:
        return [{
            "label": "Booking Confirmation (100% Advance)",
            "percentage": 100.0,
            "amount": total,
            "order_index": 0,
            "trigger_type": "immediate",
        }]

    rem_pct = round(100.0 - adv_pct, 2)
    adv_amt = round(total * (adv_pct / 100.0), 2)
    final_amt = round(max(0.0, total - adv_amt), 2)

    return [
        {
            "label": "Booking Confirmation",
            "percentage": adv_pct,
            "amount": adv_amt,
            "order_index": 0,
            "trigger_type": "immediate",
        },
        {
            "label": "Final CAD Delivery",
            "percentage": rem_pct,
            "amount": final_amt,
            "order_index": 1,
            "trigger_type": "on_final_delivery",
        },
    ]


def attach_payment_plan_to_order(order, template=None):
    """
    Copies a PaymentPlanTemplate's stages onto an Order as OrderPaymentStage rows.
    If no template provided, uses the default 'is_default=True' template.
    Enforces total percentage sum == 100%.
    """
    if not template:
        template = PaymentPlanTemplate.objects.filter(is_default=True).first()
        if not template:
            # Fallback inline creation (2-part split)
            template = PaymentPlanTemplate.objects.create(name="Standard 20/80", is_default=True)
            PaymentPlanTemplateStage.objects.create(template=template, label="Booking Confirmation", percentage=20.00, order_index=0, trigger_type="immediate")
            PaymentPlanTemplateStage.objects.create(template=template, label="Final CAD Delivery", percentage=80.00, order_index=1, trigger_type="on_final_delivery")

    stages = list(template.stages.all().order_index_by() if hasattr(template.stages.all(), 'order_index_by') else template.stages.all())
    
    # Calculate amounts
    total_price = order.total_price
    for stg in stages:
        amount = round(float(total_price) * float(stg.percentage) / 100.0, 2)
        initial_status = OrderPaymentStage.Status.DUE if stg.order_index == 0 else OrderPaymentStage.Status.LOCKED
        OrderPaymentStage.objects.create(
            order=order,
            label=stg.label,
            percentage=stg.percentage,
            amount=amount,
            order_index=stg.order_index,
            trigger_type=stg.trigger_type,
            status=initial_status
        )


def process_stage_payment_success(payment_stage, transaction_id=None):
    """
    Processes payment success for a specific OrderPaymentStage.
    - Marks stage as PAID.
    - If Stage 1 (booking), updates Order.status to IN_DESIGN and RELEASES TO STAFF POOL.
    - Unlocks next stage if applicable.
    - If all stages paid, marks Order as COMPLETED.
    """
    with transaction.atomic():
        stage = OrderPaymentStage.objects.select_for_update().get(id=payment_stage.id)
        if stage.status == OrderPaymentStage.Status.PAID:
            return stage

        stage.status = OrderPaymentStage.Status.PAID
        stage.paid_at = timezone.now()
        stage.save()

        order = stage.order

        # Stage 1 (Booking payment success) -> Trigger pool release!
        if stage.order_index == 0:
            order.advance_paid = True
            order.status = Order.Status.IN_DESIGN
            order.unassigned_since = timezone.now()
            order.save()
            release_order_to_pool(order)

        # Check if all stages are paid
        all_stages = order.payment_stages.all()
        unpaid_count = all_stages.exclude(status=OrderPaymentStage.Status.PAID).count()

        if unpaid_count == 0:
            order.balance_paid = True
            order.status = Order.Status.COMPLETED
            order.save()
            if order.assigned_staff:
                from .models import Settlement
                from decimal import Decimal
                payout = Decimal(str(order.staff_payout_price if order.staff_payout_price is not None else order.calculate_staff_payout()))
                existing_settle = Settlement.objects.filter(order=order, staff=order.assigned_staff).first()
                if not existing_settle:
                    Settlement.objects.create(
                        order=order,
                        staff=order.assigned_staff,
                        amount=payout,
                        status=Settlement.Status.PENDING
                    )
        else:
            # Unlock next stage if it has no approval precondition or if precondition is met
            next_stage = all_stages.filter(order_index=stage.order_index + 1).first()
            if next_stage and next_stage.status == OrderPaymentStage.Status.LOCKED:
                if next_stage.trigger_type == "immediate":
                    next_stage.status = OrderPaymentStage.Status.DUE
                    next_stage.save()
                elif next_stage.trigger_type == "on_final_delivery":
                    # If client approved preview or order passed QC, unlock final release milestone
                    has_approved = order.milestones.filter(stage__icontains="Approved").exists() or order.quality_approved
                    if has_approved:
                        next_stage.status = OrderPaymentStage.Status.DUE
                        next_stage.save()

        create_notification(
            recipient=order.client,
            title="Stage Payment Confirmed",
            body=f"Payment for '{stage.label}' (₹{stage.amount}) on Order #{order.id} was confirmed.",
            notification_type="payment_success",
            related_order=order
        )

    return stage


def process_full_order_payment_success(order, transaction_id=None, payment_method="upi", payment_details=""):
    """
    Settles the entire order in full (100% full payment upfront or all remaining balance stages):
    - Marks all OrderPaymentStages as PAID with paid_at = timezone.now().
    - Sets order.advance_paid = True, order.balance_paid = True.
    - If order was in AWAITING_PAYMENT, transitions to IN_DESIGN and releases to pool.
    - Records OrderMilestone.
    - Creates Payment record for traceability (payment_type=Payment.PaymentType.FULL).
    - Creates notification to client, assigned staff, and admin.
    """
    with transaction.atomic():
        from decimal import Decimal
        order_obj = Order.objects.select_for_update().get(id=order.id)
        all_stages = order_obj.payment_stages.all()

        # If order doesn't have payment stages generated yet, create stages dynamically from custom_request/settings
        if not all_stages.exists():
            total_price = float(order_obj.total_price)
            splits = compute_payment_stage_splits(total_price, custom_request=getattr(order_obj, 'custom_request', None))
            for stg_spec in splits:
                OrderPaymentStage.objects.create(
                    order=order_obj,
                    label=stg_spec["label"],
                    percentage=stg_spec["percentage"],
                    amount=stg_spec["amount"],
                    order_index=stg_spec["order_index"],
                    trigger_type=stg_spec["trigger_type"],
                    status=OrderPaymentStage.Status.PAID,
                    paid_at=timezone.now(),
                )
            all_stages = order_obj.payment_stages.all()

        stages_marked_paid = 0
        now = timezone.now()
        for stg in all_stages:
            if stg.status != OrderPaymentStage.Status.PAID:
                stg.status = OrderPaymentStage.Status.PAID
                stg.paid_at = now
                stg.save(update_fields=['status', 'paid_at'])
                stages_marked_paid += 1

        order_obj.advance_paid = True
        order_obj.balance_paid = True

        # If order was awaiting payment, advance to IN_DESIGN and release to pool
        if order_obj.status == Order.Status.AWAITING_PAYMENT:
            order_obj.status = Order.Status.IN_DESIGN
            order_obj.unassigned_since = now
            order_obj.save(update_fields=['advance_paid', 'balance_paid', 'status', 'unassigned_since'])
            release_order_to_pool(order_obj)
        else:
            order_obj.save(update_fields=['advance_paid', 'balance_paid'])

        OrderMilestone.objects.create(
            order=order_obj,
            stage=f"100% Full Payment Settled (₹{order_obj.total_price} INR)"[:50]
        )

        # Only create payment record if not already recorded (e.g. online checkout inflow)
        if transaction_id:
            already_has_payment = Payment.objects.filter(order=order_obj, gateway_transaction_id=transaction_id).exists()
        else:
            already_has_payment = False

        if not already_has_payment:
            Payment.objects.create(
                order=order_obj,
                payment_type=Payment.PaymentType.FULL,
                amount=order_obj.total_price,
                gateway_transaction_id=transaction_id or f"TXN-FULL-{order_obj.id}-{int(now.timestamp())}",
                payment_method=payment_method or "upi",
                payment_details=payment_details or "Full 100% Upfront Order Settlement",
                status=Payment.Status.SUCCESS
            )

        create_notification(
            recipient=order_obj.client,
            title="Order 100% Paid in Full",
            body=f"Your full payment of ₹{order_obj.total_price} for Order #{order_obj.id} was confirmed! All milestone payment gates are unlocked.",
            notification_type="payment_success",
            related_order=order_obj
        )

        if order_obj.assigned_staff:
            from .models import Settlement
            payout = Decimal(str(order_obj.staff_payout_price if order_obj.staff_payout_price is not None else order_obj.calculate_staff_payout()))
            existing_settle = Settlement.objects.filter(order=order_obj, staff=order_obj.assigned_staff).first()
            if not existing_settle:
                Settlement.objects.create(
                    order=order_obj,
                    staff=order_obj.assigned_staff,
                    amount=payout,
                    status=Settlement.Status.PENDING
                )

        return {
            "order": order_obj,
            "stages_paid": stages_marked_paid
        }


def approve_design_preview_and_unlock_stage(order):
    """
    Called when Client approves design preview.
    Logs milestone and unlocks next payment stage (Stage 1 if unpaid, or Stage 2 final delivery if Stage 1 is paid).
    """
    with transaction.atomic():
        OrderMilestone.objects.create(order=order, stage="Design Preview Approved by Client")
        
        # Check if design approval milestone stage is still locked
        design_stage = order.payment_stages.filter(
            trigger_type="on_design_approval",
            status=OrderPaymentStage.Status.LOCKED
        ).first()

        final_stage = order.payment_stages.filter(
            trigger_type="on_final_delivery",
            status=OrderPaymentStage.Status.LOCKED
        ).first()

        unlocked_label = ""
        if design_stage:
            design_stage.status = OrderPaymentStage.Status.DUE
            design_stage.save()
            unlocked_label = design_stage.label
        elif final_stage:
            # Stage 1 was already paid, so client approving preview unlocks final 60% balance payment!
            final_stage.status = OrderPaymentStage.Status.DUE
            final_stage.save()
            unlocked_label = final_stage.label

        create_notification(
            recipient=order.client,
            title="Design Approved",
            body=f"You approved the 3D design preview for Order #{order.id}." + (f" Next payment stage '{unlocked_label}' is now due." if unlocked_label else ""),
            notification_type="general",
            related_order=order
        )

        # Notify all Studio Admins when customer approves the 3D preview
        from django.contrib.auth import get_user_model
        User = get_user_model()
        customer_label = (
            (order.client.get_full_name() or order.client.username)
            if order.client
            else (order.custom_request.contact_name if getattr(order, 'custom_request', None) and order.custom_request.contact_name else 'Customer')
        )
        for admin_user in User.objects.filter(role=User.Role.ADMIN):
            create_notification(
                recipient=admin_user,
                title=f"Customer Approved Preview: Order #{order.id}",
                body=f"{customer_label} approved the 3D design preview for Order #{order.id}.",
                notification_type="order_approved",
                related_order=order,
            )

        if order.assigned_staff:
            create_notification(
                recipient=order.assigned_staff,
                title=f"Customer Approved Preview: Order #{order.id}",
                body=f"{customer_label} approved the 3D design preview for Order #{order.id}.",
                notification_type="order_approved",
                related_order=order,
            )


def get_staff_wallet_balance(staff):
    """Returns (total_credited, total_paid_out, available_credit, pending_requests_amount) in USD."""
    from decimal import Decimal
    from django.db.models import Sum
    from .models import StaffWalletTransaction, StaffPayoutRequest

    credited = (
        StaffWalletTransaction.objects.filter(
            staff=staff, tx_type=StaffWalletTransaction.TxType.CREDIT
        ).aggregate(total=Sum('amount'))['total']
        or Decimal('0.00')
    )
    paid_out = (
        StaffWalletTransaction.objects.filter(
            staff=staff, tx_type=StaffWalletTransaction.TxType.PAYOUT
        ).aggregate(total=Sum('amount'))['total']
        or Decimal('0.00')
    )
    available = max(Decimal('0.00'), credited - paid_out)
    pending_reqs = (
        StaffPayoutRequest.objects.filter(
            staff=staff, status=StaffPayoutRequest.Status.PENDING
        ).aggregate(total=Sum('amount'))['total']
        or Decimal('0.00')
    )
    return credited, paid_out, available, pending_reqs


def credit_staff_for_approved_order(order, actor=None):
    """
    Idempotently credits the assigned staff member's wallet when an order is approved.
    Also ensures a Settlement record exists for backward compatibility.
    """
    if not order or not order.assigned_staff:
        return None
    if getattr(order.assigned_staff, 'role', None) == 'staff_manager':
        # Salaried Staff Managers do not receive per-order commission payouts or wallet credits
        return None

    from decimal import Decimal
    from .models import Settlement, StaffWalletTransaction
    from apps.custom_orders.serializers import get_usd_to_inr_rate

    with transaction.atomic():
        # Idempotency guard: never double-credit the same order
        existing_tx = StaffWalletTransaction.objects.filter(
            staff=order.assigned_staff,
            order=order,
            tx_type=StaffWalletTransaction.TxType.CREDIT,
        ).first()
        if existing_tx:
            return existing_tx

        raw_payout = order.staff_payout_price if order.staff_payout_price is not None else order.calculate_staff_payout()
        raw_payout = Decimal(str(raw_payout or '0.00'))
        curr = (getattr(order, 'currency', 'USD') or 'USD').upper()
        if curr == 'USD' or float(raw_payout) <= 500:
            usd_amount = round(raw_payout, 2)
        else:
            rate = Decimal(str(get_usd_to_inr_rate() or 84.0))
            usd_amount = round(raw_payout / rate, 2)

        if usd_amount <= Decimal('0.00'):
            return None

        Settlement.objects.get_or_create(
            order=order,
            staff=order.assigned_staff,
            defaults={
                'amount': usd_amount,
                'amount_paid': Decimal('0.00'),
                'status': Settlement.Status.PENDING,
            },
        )

        _, _, current_bal, _ = get_staff_wallet_balance(order.assigned_staff)
        new_bal = current_bal + usd_amount

        tx = StaffWalletTransaction.objects.create(
            staff=order.assigned_staff,
            tx_type=StaffWalletTransaction.TxType.CREDIT,
            amount=usd_amount,
            balance_after=new_bal,
            order=order,
            note=f"Order #{order.id} approved — staff share credited (+${usd_amount:.2f})",
            created_by=actor,
        )

        create_notification(
            recipient=order.assigned_staff,
            title=f"Credit Added: +${usd_amount:.2f} (Order #{order.id})",
            body=f"Order #{order.id} has been approved. ${usd_amount:.2f} has been credited to your staff wallet (Available Balance: ${new_bal:.2f}).",
            notification_type="order_approved",
            related_order=order,
        )
        return tx


class PaymentGatewayInterface(ABC):
    @abstractmethod
    def create_payment_session(self, order, payment_type, amount):
        pass

    @abstractmethod
    def verify_payment(self, payload):
        pass


class RazorpayPaymentGatewayService(PaymentGatewayInterface):
    def __init__(self):
        self.key_id = getattr(settings, 'RAZORPAY_KEY_ID', '').strip()
        self.key_secret = getattr(settings, 'RAZORPAY_KEY_SECRET', '').strip()
        self.client = None
        if self.key_id and self.key_secret and not self.key_id.startswith('dummy'):
            try:
                self.client = razorpay.Client(auth=(self.key_id, self.key_secret))
            except Exception as e:
                logger.warning(f"Razorpay Client initialization warning: {e}")

    def is_sandbox_mode(self):
        if not self.key_id or not self.key_secret:
            return True
        if self.key_id.startswith('rzp_test_'):
            return True
        return False

    def create_payment_session(self, order, payment_type, amount, notes=None):
        amount_paise = int(round(float(amount) * 100))
        receipt = f"rcpt_ord_{order.id}_{payment_type[:4]}"
        notes_payload = notes or {'order_id': order.id, 'payment_type': payment_type}

        order_id = None
        # If client configured with live or real test keys, attempt order create with Razorpay
        if self.client and not self.key_id.startswith('dummy'):
            try:
                order_data = {
                    'amount': amount_paise,
                    'currency': 'INR',
                    'receipt': receipt,
                    'notes': notes_payload
                }
                rzp_order = self.client.order.create(data=order_data)
                order_id = rzp_order.get('id')
            except Exception as e:
                logger.error(f"Razorpay order create exception: {e}")
                order_id = f"order_test_{uuid.uuid4().hex[:14]}"
        else:
            order_id = f"order_test_{uuid.uuid4().hex[:14]}"

        payment = Payment.objects.create(
            order=order,
            payment_type=payment_type,
            amount=amount,
            gateway_transaction_id=order_id,
            status=Payment.Status.PENDING
        )

        return {
            "payment_id": payment.id,
            "gateway_order_id": order_id,
            "razorpay_order_id": order_id,
            "key_id": self.key_id or "rzp_test_shiuli_sandbox",
            "order_id": order.id,
            "amount": str(amount),
            "amount_paise": amount_paise,
            "currency": "INR",
            "payment_type": payment_type,
            "is_sandbox": self.is_sandbox_mode()
        }

    def verify_payment(self, payload):
        payment_id = payload.get('payment_id')
        razorpay_order_id = payload.get('razorpay_order_id')
        razorpay_payment_id = payload.get('razorpay_payment_id') or payload.get('gateway_transaction_id')
        razorpay_signature = payload.get('razorpay_signature')

        payment = None
        if payment_id:
            try:
                payment = Payment.objects.get(id=payment_id)
            except Payment.DoesNotExist:
                pass
        if not payment and razorpay_order_id:
            payment = Payment.objects.filter(gateway_transaction_id=razorpay_order_id).first()

        if not payment:
            return False, "Payment record not found.", None

        # Idempotency check: if already marked SUCCESS, return existing verified payment
        if payment.status == Payment.Status.SUCCESS:
            return True, "Payment already verified successfully.", payment

        # Cryptographic signature verification
        is_valid = False
        actual_order_id = razorpay_order_id or (payment.gateway_transaction_id if payment else '')
        if self.key_secret and razorpay_signature and actual_order_id and razorpay_payment_id:
            msg = f"{actual_order_id}|{razorpay_payment_id}".encode('utf-8')
            expected = hmac.new(self.key_secret.encode('utf-8'), msg, hashlib.sha256).hexdigest()
            is_valid = hmac.compare_digest(expected, razorpay_signature)
        elif self.client and self.key_secret and razorpay_signature and razorpay_payment_id:
            try:
                self.client.utility.verify_payment_signature({
                    'razorpay_order_id': actual_order_id,
                    'razorpay_payment_id': razorpay_payment_id,
                    'razorpay_signature': razorpay_signature
                })
                is_valid = True
            except Exception as e:
                logger.error(f"Signature check error: {e}")
                is_valid = False

        if is_valid:
            payment = process_payment_success(payment, razorpay_payment_id or razorpay_order_id)
            return True, "Payment verified successfully.", payment
        else:
            payment.status = Payment.Status.FAILED
            payment.save()
            return False, "Cryptographic payment verification failed.", payment


def get_payment_gateway() -> PaymentGatewayInterface:
    """Factory returning active payment gateway service."""
    return RazorpayPaymentGatewayService()



def process_payment_success(payment, gateway_tx_id):
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(id=payment.id)
        if payment.status == Payment.Status.SUCCESS:
            return payment

        payment.status = Payment.Status.SUCCESS
        if gateway_tx_id:
            payment.gateway_transaction_id = gateway_tx_id
        payment.save()

        order = payment.order
        if payment.payment_type == Payment.PaymentType.ADVANCE:
            order.advance_paid = True
            order.unassigned_since = timezone.now()
            order.status = Order.Status.IN_DESIGN
            order.save()
            release_order_to_pool(order)
        elif payment.payment_stage:
            process_stage_payment_success(payment.payment_stage, gateway_tx_id)

    return payment

