import logging
import os
from decimal import Decimal
import secrets
from datetime import timedelta
from django.http import FileResponse, StreamingHttpResponse
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.conf import settings
from django.contrib.auth.hashers import make_password, check_password
from apps.core.email_service import send_dynamic_mail as send_mail, send_otp_email, build_luxury_email_html
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response

logger = logging.getLogger(__name__)

from apps.core.permissions import IsClient, IsStaff, IsAdmin, IsStaffOrAdmin, IsStaffManager, IsAdminOrStaffManager, is_staff_manager_user
from apps.accounts.models import User
from apps.catalog.pricing_service import get_usd_to_inr_rate
from apps.staff_management.models import PlatformSettings
from apps.payments.models import OrderPaymentStage
from .models import (
    CustomRequest, NegotiationMessage, Order, OrderMilestone, OrderDeliverable,
    RevisionRequest, AestheticStyle, MetalAlloy, GemstoneOption, PricingRule,
    CustomRequestGemstone, CustomRequestImage, OptionGroup, OptionValue,
    CustomRequestSelection, CustomRequestStone
)
from .serializers import (
    CustomRequestSerializer,
    NegotiationMessageSerializer,
    OrderSerializer,
    StaffOrderSerializer,
    AdminOrderSerializer,
    ClientOrderSerializer,
    OrderMilestoneSerializer,
    OrderDeliverableSerializer,
    RevisionRequestSerializer,
    AestheticStyleSerializer,
    MetalAlloySerializer,
    GemstoneOptionSerializer,
    PricingRuleSerializer,
    CustomRequestImageSerializer,
    OptionGroupSerializer,
    OptionValueSerializer
)
from .services import accept_order, complete_order, release_order_to_pool, create_notification


def generate_6digit_otp():
    """Generates a cryptographically secure 6-digit integer string."""
    return f"{secrets.randbelow(900000) + 100000}"


class IsAdminOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated and getattr(request.user, 'role', None) == 'admin')


class OptionGroupViewSet(viewsets.ModelViewSet):
    queryset = OptionGroup.objects.all().order_by('display_order', 'id')
    serializer_class = OptionGroupSerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None


class OptionValueViewSet(viewsets.ModelViewSet):
    queryset = OptionValue.objects.all().order_by('display_order', 'id')
    serializer_class = OptionValueSerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        # Check protection against in-use options
        selection_count = instance.customrequestselection_set.count() if hasattr(instance, 'customrequestselection_set') else instance.selections.count() if hasattr(instance, 'selections') else 0
        delivery_count = instance.delivery_requests.count() if hasattr(instance, 'delivery_requests') else 0
        total_used = selection_count + delivery_count

        if total_used > 0:
            return Response(
                {"error": f"This option is used by {total_used} past request(s) — deactivate it (set is_active=False) instead of deleting."},
                status=status.HTTP_400_BAD_REQUEST
            )
        return super().destroy(request, *args, **kwargs)


class AestheticStyleViewSet(viewsets.ModelViewSet):
    queryset = AestheticStyle.objects.all()
    serializer_class = AestheticStyleSerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None


class MetalAlloyViewSet(viewsets.ModelViewSet):
    queryset = MetalAlloy.objects.all()
    serializer_class = MetalAlloySerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None


class GemstoneOptionViewSet(viewsets.ModelViewSet):
    queryset = GemstoneOption.objects.all()
    serializer_class = GemstoneOptionSerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None


class PricingRuleViewSet(viewsets.ModelViewSet):
    queryset = PricingRule.objects.all()
    serializer_class = PricingRuleSerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None


class CustomRequestViewSet(viewsets.ModelViewSet):
    serializer_class = CustomRequestSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_permissions(self):
        if self.action in ['estimate', 'upload_sketch']:
            return [permissions.AllowAny()]
        return super().get_permissions()

    def get_queryset(self):
        from .services import cleanup_expired_unpaid_custom_orders
        try:
            cleanup_expired_unpaid_custom_orders()
        except Exception:
            pass

        user = self.request.user
        if not user or not user.is_authenticated:
            return CustomRequest.objects.none()

        mode = self.request.query_params.get('request_mode')
        include_expired = str(self.request.query_params.get('include_expired', '')).lower() in ['1', 'true', 'yes']

        # Admin, Staff (Lead CAD Engineers), and Staff Manager can view all active custom design requests
        if getattr(user, 'role', None) in ['admin', 'staff', 'staff_manager'] or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False):
            qs = CustomRequest.objects.all().order_by('-created_at')
            if self.action == 'list' and not include_expired:
                qs = qs.exclude(status=CustomRequest.Status.EXPIRED)
            if mode:
                qs = qs.filter(request_mode=mode)
            return qs

        # Strictly scope to the logged-in client's own requests
        user_email = (user.email or '').strip()
        if user_email:
            qs = CustomRequest.objects.filter(
                Q(client=user) | Q(contact_email__iexact=user_email)
            ).order_by('-created_at').distinct()
        else:
            qs = CustomRequest.objects.filter(client=user).order_by('-created_at')

        if mode:
            qs = qs.filter(request_mode=mode)
        return qs

    def perform_create(self, serializer):
        user = self.request.user if (self.request.user and self.request.user.is_authenticated) else None
        if not user:
            from rest_framework.exceptions import NotAuthenticated
            raise NotAuthenticated("Authentication required: you must be logged in to place a custom design order.")
        serializer.save(client=user, status=CustomRequest.Status.NEW)

    def _is_editable_by_client(self, custom_req):
        has_active_order = (
            hasattr(custom_req, 'order')
            and custom_req.order is not None
            and not getattr(custom_req.order, 'is_deleted', False)
        )
        if has_active_order:
            return False
        return custom_req.status in [
            CustomRequest.Status.NEW,
            CustomRequest.Status.QUOTED,
            CustomRequest.Status.NEGOTIATING,
        ]

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        user = request.user
        if is_staff_manager_user(user):
            return Response(
                {"error": "Staff Managers cannot edit customer details or request pricing."},
                status=status.HTTP_403_FORBIDDEN,
            )
        is_admin = (
            getattr(user, 'role', None) in ['admin', 'staff']
            or getattr(user, 'is_staff', False)
            or getattr(user, 'is_superuser', False)
        )

        if not is_admin:
            if not self._is_editable_by_client(instance):
                return Response(
                    {
                        "error": "Order locked: you cannot edit this custom order after it has been accepted/converted or the negotiation price has been finalized."
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

            # Prevent clients from mutating admin-controlled or status fields
            protected_fields = {
                'status',
                'agreed_price',
                'agreed_at',
                'admin_commission_percentage',
                'advance_payment_percentage',
                'admin_call_notes',
                'client',
            }
            mutable_data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
            for field in protected_fields:
                if field in mutable_data:
                    mutable_data.pop(field, None)
            serializer = self.get_serializer(instance, data=mutable_data, partial=partial)
        else:
            serializer = self.get_serializer(instance, data=request.data, partial=partial)

        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        return Response(serializer.data)

    def partial_update(self, request, *args, **kwargs):
        kwargs['partial'] = True
        return self.update(request, *args, **kwargs)

    @action(detail=False, methods=['post'], permission_classes=[permissions.AllowAny], url_path='upload-sketch')
    def upload_sketch(self, request):
        file_obj = request.FILES.get('image') or request.FILES.get('sketch') or request.FILES.get('file')
        if not file_obj:
            return Response({"error": "No image or CAD file provided."}, status=status.HTTP_400_BAD_REQUEST)

        sketch = CustomRequestImage.objects.create(image=file_obj, is_draft=True)
        return Response(
            CustomRequestImageSerializer(sketch, context={'request': request}).data,
            status=status.HTTP_201_CREATED
        )

    @action(detail=False, methods=['post'], permission_classes=[permissions.AllowAny], url_path='estimate')
    def estimate(self, request):
        category_id = request.data.get('category_id') or request.data.get('category')
        option_value_ids = request.data.get('option_value_ids') or request.data.get('selected_value_ids') or []
        selections = request.data.get('selections', [])
        stones = request.data.get('stones') or request.data.get('gemstones') or []
        is_metal_only = request.data.get('is_metal_only', False)
        delivery_speed_id = request.data.get('delivery_speed_id') or request.data.get('delivery_speed')

        breakdown = []

        base_price = 150.00
        if category_id:
            try:
                rule = PricingRule.objects.get(category_id=category_id)
                base_price = float(rule.base_price)
            except PricingRule.DoesNotExist:
                base_price = 150.00
        breakdown.append({"label": "Base CAD Construction Rate", "amount": base_price})

        # Collect option value IDs from selections array if passed
        if selections and isinstance(selections, list):
            for sel in selections:
                if isinstance(sel, dict) and sel.get('value'):
                    val_id = sel.get('value')
                    if val_id and val_id not in option_value_ids:
                        option_value_ids.append(val_id)

        if delivery_speed_id and delivery_speed_id not in option_value_ids:
            option_value_ids.append(delivery_speed_id)

        flat_modifiers_sum = 0.0
        percent_multiplier = 1.0

        if option_value_ids:
            option_vals = OptionValue.objects.filter(id__in=option_value_ids, is_active=True)
            for val in option_vals:
                mod_val = float(val.price_modifier)
                if val.modifier_type == OptionValue.ModifierType.PERCENT:
                    if mod_val > 0:
                        percent_multiplier += (mod_val / 100.0)
                        breakdown.append({"label": f"{val.group.label}: {val.label} (+{mod_val}%)", "amount": 0})
                else:
                    if mod_val != 0:
                        flat_modifiers_sum += mod_val
                        breakdown.append({"label": f"{val.group.label}: {val.label}", "amount": mod_val})

        # Stones calculation
        stones_total = 0.0
        if not is_metal_only and stones and isinstance(stones, list):
            for st in stones:
                if isinstance(st, dict):
                    qty = int(st.get('quantity', 1))
                    unit_cost = 25.0
                    stone_label = st.get('stone_type', 'Gemstone')
                    stone_size = st.get('size_value') or ''
                    stone_unit = st.get('size_unit') or 'carat'
                    
                    cost = qty * unit_cost
                    stones_total += cost
                    breakdown.append({
                        "label": f"Stone: {qty}x {stone_label} ({stone_size} {stone_unit})",
                        "amount": cost
                    })

        subtotal = (base_price + flat_modifiers_sum + stones_total)
        total_estimated = round(subtotal * percent_multiplier, 2)

        return Response({
            "estimated_price": total_estimated,
            "currency": "INR",
            "breakdown": breakdown
        })

    # STAGE 2 — ADMIN OR STAFF REVIEWS & SENDS OFFICIAL PRICE QUOTE
    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='quote')
    def send_quote(self, request, pk=None):
        if not (getattr(request.user, 'role', None) in ['admin', 'staff', 'staff_manager'] or getattr(request.user, 'is_superuser', False)):
            return Response({"error": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        custom_req = self.get_object()
        price = request.data.get('price')
        message_text = request.data.get('message', '')
        adv_pct_raw = request.data.get('advance_payment_percentage')

        if not price:
            return Response({"error": "Price quote is required."}, status=status.HTTP_400_BAD_REQUEST)

        if adv_pct_raw is not None and str(adv_pct_raw).strip() != '':
            try:
                adv_pct = round(min(100.0, max(1.0, float(adv_pct_raw))), 2)
                custom_req.advance_payment_percentage = Decimal(str(adv_pct))
            except (ValueError, TypeError):
                return Response({"error": "Invalid advance_payment_percentage value."}, status=status.HTTP_400_BAD_REQUEST)

        f_price = float(price)
        usd_val = round(f_price, 2)
        inr_val = int(round(f_price * get_usd_to_inr_rate()))

        eff_adv = custom_req.get_effective_advance_percentage()
        disp = f"${usd_val:.2f} USD (≈ ₹{inr_val:,})"

        custom_req.agreed_price = price
        custom_req.status = CustomRequest.Status.QUOTED
        custom_req.save()

        NegotiationMessage.objects.create(
            request=custom_req,
            sender_type=NegotiationMessage.SenderType.ADMIN,
            message=message_text or f"Official Quote issued: {disp} • {eff_adv:g}% Advance to confirm",
            offered_price=price
        )

        create_notification(
            recipient=custom_req.client,
            title="Design Quote Ready!",
            body=f"Studio sent an official quote of {disp} ({eff_adv:g}% advance required to start) for Custom Request #{custom_req.id}.",
            notification_type="quote_received",
            related_order=None
        )

        return Response(CustomRequestSerializer(custom_req, context={'request': request}).data)

    # STAGE 3 — TWO-WAY NEGOTIATION (CLIENT OR ADMIN/STAFF COUNTER)
    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='negotiate')
    def negotiate(self, request, pk=None):
        custom_req = self.get_object()
        counter_price = request.data.get('price')
        message_text = request.data.get('message', '')
        adv_pct_raw = request.data.get('advance_payment_percentage')

        if not message_text and not counter_price:
            return Response({"error": "Message or counter-offer price is required."}, status=status.HTTP_400_BAD_REQUEST)

        sender_type = NegotiationMessage.SenderType.ADMIN if (getattr(request.user, 'role', None) in ['admin', 'staff', 'staff_manager'] or getattr(request.user, 'is_superuser', False)) else NegotiationMessage.SenderType.CLIENT

        if sender_type == NegotiationMessage.SenderType.ADMIN and adv_pct_raw is not None and str(adv_pct_raw).strip() != '':
            try:
                adv_pct = round(min(100.0, max(1.0, float(adv_pct_raw))), 2)
                custom_req.advance_payment_percentage = Decimal(str(adv_pct))
            except (ValueError, TypeError):
                return Response({"error": "Invalid advance_payment_percentage value."}, status=status.HTTP_400_BAD_REQUEST)

        custom_req.status = CustomRequest.Status.NEGOTIATING
        if counter_price:
            custom_req.agreed_price = counter_price
        custom_req.save()

        NegotiationMessage.objects.create(
            request=custom_req,
            sender_type=sender_type,
            message=message_text,
            offered_price=counter_price
        )

        # Notify other party
        recipient = custom_req.client if sender_type == NegotiationMessage.SenderType.ADMIN else None
        if recipient:
            disp_counter = ""
            if counter_price:
                f_c = float(counter_price)
                disp_counter = f"${round(f_c, 2):.2f} USD (≈ ₹{int(round(f_c * get_usd_to_inr_rate())):,})"
            create_notification(
                recipient=recipient,
                title="New Negotiation Counter-Offer",
                body=f"New counter offer for Request #{custom_req.id}: {disp_counter or 'Note added'}",
                notification_type="negotiation"
            )

        return Response(CustomRequestSerializer(custom_req, context={'request': request}).data)

    # ADMIN RECORD CASH PAYMENT RECEIVED FOR A CUSTOM REQUEST ORDER
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='record-cash-payment')
    def record_cash_payment(self, request, pk=None):
        from apps.payments.models import Payment, OrderPaymentStage
        from apps.payments.services import compute_payment_stage_splits, release_order_to_pool
        from django.db.models import Sum

        custom_req = self.get_object()
        raw_amount = request.data.get('amount')
        note = str(request.data.get('note', '') or '').strip()

        try:
            cash_amount = Decimal(str(raw_amount))
            if cash_amount <= 0:
                raise ValueError()
        except Exception:
            return Response({"error": "Please enter a valid cash amount greater than 0."}, status=status.HTTP_400_BAD_REQUEST)

        order = getattr(custom_req, 'order', None)
        if not order or getattr(order, 'is_deleted', False):
            return Response({"error": "No active order linked to this custom request yet. Accept the quote first."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            order_obj = Order.objects.select_for_update().get(id=order.id)
            now = timezone.now()

            # Ensure payment stages exist
            if not order_obj.payment_stages.exists():
                adv_pct = custom_req.get_effective_advance_percentage()
                splits = compute_payment_stage_splits(float(order_obj.total_price), advance_pct=adv_pct, custom_request=custom_req)
                for stg_spec in splits:
                    OrderPaymentStage.objects.create(
                        order=order_obj,
                        label=stg_spec["label"],
                        percentage=stg_spec["percentage"],
                        amount=stg_spec["amount"],
                        order_index=stg_spec["order_index"],
                        trigger_type=stg_spec["trigger_type"],
                        status=OrderPaymentStage.Status.DUE if stg_spec["order_index"] == 0 else OrderPaymentStage.Status.LOCKED,
                    )

            total_paid_before = Payment.objects.filter(
                order=order_obj,
                status=Payment.Status.SUCCESS
            ).aggregate(total=Sum('amount'))['total'] or Decimal('0.00')
            total_paid_after = total_paid_before + cash_amount

            if total_paid_after >= order_obj.total_price:
                pay_type = Payment.PaymentType.FULL if total_paid_before == 0 else Payment.PaymentType.BALANCE
            elif not order_obj.advance_paid:
                pay_type = Payment.PaymentType.ADVANCE
            else:
                pay_type = Payment.PaymentType.BALANCE

            Payment.objects.create(
                order=order_obj,
                payment_type=pay_type,
                amount=cash_amount,
                gateway_transaction_id=f"CASH_{order_obj.id}_{int(now.timestamp())}",
                payment_method="cash",
                payment_details=note or "Cash payment received by Studio Admin",
                status=Payment.Status.SUCCESS,
                admin_verified_at=now,
                admin_verified_by=request.user,
            )

            # Mark stages paid sequentially based on cumulative verified payments
            cumulative_needed = Decimal('0.00')
            for stg in order_obj.payment_stages.order_by('order_index'):
                cumulative_needed += Decimal(str(stg.amount))
                if total_paid_after >= cumulative_needed and stg.status != OrderPaymentStage.Status.PAID:
                    stg.status = OrderPaymentStage.Status.PAID
                    stg.paid_at = now
                    stg.save(update_fields=['status', 'paid_at'])

            if total_paid_after >= Decimal(str(order_obj.advance_amount or 0)) or order_obj.payment_stages.filter(order_index=0, status=OrderPaymentStage.Status.PAID).exists():
                order_obj.advance_paid = True
            if total_paid_after >= Decimal(str(order_obj.total_price or 0)):
                order_obj.balance_paid = True

            if order_obj.advance_paid and order_obj.status == Order.Status.AWAITING_PAYMENT:
                order_obj.status = Order.Status.IN_DESIGN
                order_obj.unassigned_since = now
                order_obj.save(update_fields=['advance_paid', 'balance_paid', 'status', 'unassigned_since'])
                release_order_to_pool(order_obj)
            else:
                order_obj.save(update_fields=['advance_paid', 'balance_paid'])

            inr_approx = int(round(float(cash_amount) * get_usd_to_inr_rate()))
            OrderMilestone.objects.create(
                order=order_obj,
                stage=f"Cash payment recorded by Admin: ${float(cash_amount):.2f} USD (≈ ₹{inr_approx:,})" + (f" • {note}" if note else "")
            )
            create_notification(
                recipient=order_obj.client,
                title="Cash Payment Recorded",
                body=f"Studio recorded your cash payment of ${float(cash_amount):.2f} USD (≈ ₹{inr_approx:,}) for Order #{order_obj.id}.",
                notification_type="payment_received",
                related_order=order_obj
            )

        return Response(CustomRequestSerializer(custom_req, context={'request': request}).data)

    # ADMIN CALL & CONSULTATION NOTES (SAVED PER PARTICULAR ORDER/REQUEST)
    @action(detail=True, methods=['post', 'patch'], permission_classes=[permissions.IsAuthenticated], url_path='update-notes')
    def update_notes(self, request, pk=None):
        custom_req = self.get_object()
        notes = request.data.get('admin_call_notes', request.data.get('notes', ''))
        custom_req.admin_call_notes = notes
        custom_req.save(update_fields=['admin_call_notes'])

        # Keep linked Order in sync if existing
        if hasattr(custom_req, 'order') and custom_req.order:
            try:
                custom_req.order.admin_call_notes = notes
                custom_req.order.save(update_fields=['admin_call_notes'])
            except Exception:
                pass

        return Response({
            "status": "success",
            "id": custom_req.id,
            "admin_call_notes": custom_req.admin_call_notes,
            "message": f"Admin notes saved for Request #{custom_req.id}"
        })

    # STAGE 3 — ACCEPT QUOTE / OFFER (LOCKS AGREED_PRICE)
    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='accept-quote')
    def accept_quote(self, request, pk=None):
        custom_req = self.get_object()
        if custom_req.status not in [CustomRequest.Status.QUOTED, CustomRequest.Status.NEGOTIATING]:
            return Response({"error": "Custom request cannot be accepted in its current state."}, status=status.HTTP_400_BAD_REQUEST)

        is_admin = getattr(request.user, 'role', None) in ['admin', 'staff', 'staff_manager'] or request.user.is_superuser
        latest_offer = custom_req.messages.filter(offered_price__isnull=False).order_by('-created_at').first()

        # Prevent parties from accepting their own offer
        if latest_offer:
            if not is_admin and latest_offer.sender_type == NegotiationMessage.SenderType.CLIENT:
                return Response({"error": "You cannot accept your own counter-offer. Please wait for SuperAdmin to review and accept your offer."}, status=status.HTTP_400_BAD_REQUEST)
            if is_admin and latest_offer.sender_type == NegotiationMessage.SenderType.ADMIN:
                return Response({"error": "You cannot accept your own quote. Awaiting client decision."}, status=status.HTTP_400_BAD_REQUEST)

        if is_admin and request.data.get('advance_payment_percentage') not in [None, '']:
            try:
                adv_override = round(min(100.0, max(1.0, float(request.data.get('advance_payment_percentage')))), 2)
                custom_req.advance_payment_percentage = Decimal(str(adv_override))
            except (ValueError, TypeError):
                return Response({"error": "Invalid advance_payment_percentage value."}, status=status.HTTP_400_BAD_REQUEST)

        custom_req.status = CustomRequest.Status.AGREED
        custom_req.agreed_at = timezone.now()
        if latest_offer and latest_offer.offered_price:
            custom_req.agreed_price = latest_offer.offered_price
        elif not custom_req.agreed_price:
            custom_req.agreed_price = custom_req.estimated_price_shown or 100.00
        custom_req.save()

        # Create Order & dynamic payment stages in AWAITING_PAYMENT.
        # IMPORTANT: Do NOT mark IN_DESIGN or release to staff pool until client pays the advance!
        from apps.payments.models import OrderPaymentStage
        from apps.payments.services import compute_payment_stage_splits

        total_price = float(custom_req.agreed_price)
        comm_pct = custom_req.admin_commission_percentage if custom_req.admin_commission_percentage is not None else 20.00
        payout_price = round(total_price * (100.0 - float(comm_pct)) / 100.0, 2)
        adv_pct = custom_req.get_effective_advance_percentage()
        splits = compute_payment_stage_splits(total_price, advance_pct=adv_pct, custom_request=custom_req)
        advance_amount = splits[0]["amount"]
        order_currency = "USD"
        orig_price_usd = round(total_price, 2)

        existing_order = getattr(custom_req, 'order', None)
        if not existing_order or getattr(existing_order, 'is_deleted', False):
            order = Order.objects.create(
                client=custom_req.client,
                order_type=Order.OrderType.CUSTOM,
                custom_request=custom_req,
                total_price=total_price,
                currency=order_currency,
                original_price_usd=orig_price_usd,
                exchange_rate=get_usd_to_inr_rate(),
                admin_commission_percentage=comm_pct,
                staff_payout_price=payout_price,
                advance_amount=advance_amount,
                advance_paid=False,
                deadline_hours=72,
                status=Order.Status.AWAITING_PAYMENT,
            )
            for stg_spec in splits:
                OrderPaymentStage.objects.create(
                    order=order,
                    label=stg_spec["label"],
                    percentage=stg_spec["percentage"],
                    amount=stg_spec["amount"],
                    order_index=stg_spec["order_index"],
                    trigger_type=stg_spec["trigger_type"],
                    status=OrderPaymentStage.Status.DUE if stg_spec["order_index"] == 0 else OrderPaymentStage.Status.LOCKED,
                )
        else:
            order = existing_order
            if not order.advance_paid:
                order.total_price = total_price
                order.currency = order_currency
                order.original_price_usd = orig_price_usd
                order.exchange_rate = get_usd_to_inr_rate()
                order.admin_commission_percentage = comm_pct
                order.staff_payout_price = payout_price
                order.advance_amount = advance_amount
                order.status = Order.Status.AWAITING_PAYMENT
                order.save()
                order.payment_stages.all().delete()
                for stg_spec in splits:
                    OrderPaymentStage.objects.create(
                        order=order,
                        label=stg_spec["label"],
                        percentage=stg_spec["percentage"],
                        amount=stg_spec["amount"],
                        order_index=stg_spec["order_index"],
                        trigger_type=stg_spec["trigger_type"],
                        status=OrderPaymentStage.Status.DUE if stg_spec["order_index"] == 0 else OrderPaymentStage.Status.LOCKED,
                    )

        create_notification(
            recipient=custom_req.client,
            title=f"Quote Confirmed — Pay {adv_pct:g}% Advance to Begin",
            body=f"Price confirmed for Request #{custom_req.id}. Please complete your {adv_pct:g}% advance payment within 30 days to activate your order.",
            notification_type="order_configured",
            related_order=order
        )

        return Response({
            "message": f"Quote accepted! Order created awaiting {adv_pct:g}% advance payment.",
            "request": CustomRequestSerializer(custom_req, context={'request': request}).data
        })

    # ADMIN CUSTOMIZE ADVANCE / FIRST-PAY PERCENTAGE (1-100%) BEFORE OR AFTER QUOTE AGREEMENT (WHILE UNPAID)
    @action(detail=True, methods=['post', 'patch'], permission_classes=[IsStaffOrAdmin], url_path='set-advance-percentage')
    def set_advance_percentage(self, request, pk=None):
        if is_staff_manager_user(request.user):
            return Response({"error": "Staff Managers cannot alter payment terms."}, status=status.HTTP_403_FORBIDDEN)
        from apps.payments.models import OrderPaymentStage
        from apps.payments.services import compute_payment_stage_splits

        custom_req = self.get_object()
        raw_pct = request.data.get('advance_payment_percentage')
        if raw_pct is None or str(raw_pct).strip() == '':
            return Response({"error": "advance_payment_percentage is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            adv_pct = round(float(raw_pct), 2)
        except (ValueError, TypeError):
            return Response({"error": "Invalid advance percentage."}, status=status.HTTP_400_BAD_REQUEST)

        if adv_pct < 1 or adv_pct > 100:
            return Response({"error": "Advance payment percentage must be between 1% and 100%."}, status=status.HTTP_400_BAD_REQUEST)

        existing_order = getattr(custom_req, 'order', None)
        if existing_order and not existing_order.is_deleted and (
            existing_order.advance_paid
            or existing_order.payment_stages.filter(status=OrderPaymentStage.Status.PAID).exists()
        ):
            return Response({"error": "Cannot modify advance percentage after client has already made a payment."}, status=status.HTTP_400_BAD_REQUEST)

        custom_req.advance_payment_percentage = Decimal(str(adv_pct))
        custom_req.save(update_fields=['advance_payment_percentage'])

        if existing_order and not existing_order.is_deleted:
            total_price = float(existing_order.total_price or custom_req.agreed_price or 0)
            splits = compute_payment_stage_splits(total_price, advance_pct=adv_pct, custom_request=custom_req)
            existing_order.advance_amount = splits[0]["amount"]
            existing_order.status = Order.Status.AWAITING_PAYMENT
            existing_order.save(update_fields=['advance_amount', 'status'])
            existing_order.payment_stages.all().delete()
            for stg_spec in splits:
                OrderPaymentStage.objects.create(
                    order=existing_order,
                    label=stg_spec["label"],
                    percentage=stg_spec["percentage"],
                    amount=stg_spec["amount"],
                    order_index=stg_spec["order_index"],
                    trigger_type=stg_spec["trigger_type"],
                    status=OrderPaymentStage.Status.DUE if stg_spec["order_index"] == 0 else OrderPaymentStage.Status.LOCKED,
                )

        return Response({
            "message": f"Advance payment updated to {adv_pct:g}%.",
            "request": CustomRequestSerializer(custom_req, context={'request': request}).data
        })

    # STAGE 4 — ADMIN SETS THE PAYMENT PLAN + COMPLETION DEADLINE
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='configure-order')
    def configure_order(self, request, pk=None):
        from apps.payments.models import OrderPaymentStage
        custom_req = self.get_object()

        if custom_req.status != CustomRequest.Status.AGREED:
            return Response({"error": "Request must be in 'AGREED' status before order configuration."}, status=status.HTTP_400_BAD_REQUEST)

        if not custom_req.agreed_price:
            return Response({"error": "Agreed price is required to configure order."}, status=status.HTTP_400_BAD_REQUEST)

        deadline_hours = int(request.data.get('deadline_hours', 72))
        stages_data = request.data.get('payment_stages')

        # Default dynamic payment plan based on request/platform advance percentage
        if not stages_data or not isinstance(stages_data, list):
            from apps.payments.services import compute_payment_stage_splits
            stages_data = compute_payment_stage_splits(
                float(custom_req.agreed_price),
                advance_pct=custom_req.get_effective_advance_percentage(),
                custom_request=custom_req,
            )

        # Verify percentages sum to 100%
        total_percentage = sum(float(s.get('percentage', 0)) for s in stages_data)
        if abs(total_percentage - 100.0) > 0.01:
            return Response({"error": f"Payment plan percentages must sum to 100% (currently sums to {total_percentage}%)."}, status=status.HTTP_400_BAD_REQUEST)

        total_price = float(custom_req.agreed_price)
        advance_amount = round(total_price * (float(stages_data[0].get('percentage', 10)) / 100.0), 2)

        # Create or update linked Order
        if hasattr(custom_req, 'order') and custom_req.order:
            order = custom_req.order
            order.total_price = total_price
            order.advance_amount = advance_amount
            order.deadline_hours = deadline_hours
            order.status = Order.Status.AWAITING_PAYMENT
            order.save()
            order.payment_stages.all().delete()
        else:
            order = Order.objects.create(
                client=custom_req.client,
                order_type=Order.OrderType.CUSTOM,
                custom_request=custom_req,
                total_price=total_price,
                advance_amount=advance_amount,
                deadline_hours=deadline_hours,
                status=Order.Status.AWAITING_PAYMENT
            )

        # Create OrderPaymentStage rows
        for idx, stage_info in enumerate(stages_data):
            pct = float(stage_info.get('percentage', 0))
            amt = round(total_price * (pct / 100.0), 2)
            stage_status = OrderPaymentStage.Status.DUE if idx == 0 else OrderPaymentStage.Status.LOCKED

            OrderPaymentStage.objects.create(
                order=order,
                label=stage_info.get('label', f"Stage {idx + 1}"),
                percentage=pct,
                amount=amt,
                order_index=idx,
                trigger_type=stage_info.get('trigger_type', 'immediate'),
                status=stage_status
            )

        create_notification(
            recipient=custom_req.client,
            title="Custom Order Configured!",
            body=f"Your order payment plan & deadline ({deadline_hours}h) have been set. Please pay Stage 1 Booking payment to start design.",
            notification_type="order_configured",
            related_order=order
        )

        return Response(AdminOrderSerializer(order, context={'request': request}).data, status=status.HTTP_201_CREATED)

    # ADMIN UPDATE CONSULTATION & TELEGRAM / WHATSAPP NOTES
    @action(detail=True, methods=['post', 'patch'], permission_classes=[permissions.IsAuthenticated], url_path='update-notes')
    def update_notes(self, request, pk=None):
        custom_req = self.get_object()
        notes = request.data.get('admin_call_notes', request.data.get('notes', ''))
        custom_req.admin_call_notes = notes
        custom_req.save(update_fields=['admin_call_notes'])
        if hasattr(custom_req, 'order') and custom_req.order:
            try:
                custom_req.order.admin_call_notes = notes
                custom_req.order.save(update_fields=['admin_call_notes'])
            except Exception:
                pass
        return Response({
            "status": "success",
            "id": custom_req.id,
            "admin_call_notes": custom_req.admin_call_notes,
            "message": f"Admin notes saved for Custom Request #{custom_req.id}"
        })

    # ADMIN EDIT ALL CUSTOM REQUEST DETAILS
    @action(detail=True, methods=['patch', 'put', 'post'], permission_classes=[IsAdmin], url_path='admin-update')
    def admin_update(self, request, pk=None):
        from apps.catalog.models import Category
        custom_req = self.get_object()
        data = request.data

        if 'contact_name' in data or 'client_name' in data:
            custom_req.contact_name = data.get('contact_name') or data.get('client_name')
        if 'contact_phone' in data or 'client_phone' in data:
            custom_req.contact_phone = data.get('contact_phone') or data.get('client_phone')
        if 'contact_email' in data or 'client_email' in data:
            custom_req.contact_email = data.get('contact_email') or data.get('client_email')
        if 'description' in data:
            custom_req.description = data.get('description', '')
        if 'special_instructions' in data:
            custom_req.special_instructions = data.get('special_instructions', '')
        if 'category' in data or 'category_id' in data:
            cat_id = data.get('category') or data.get('category_id')
            if cat_id:
                if str(cat_id).isdigit():
                    custom_req.category = Category.objects.filter(id=int(cat_id)).first() or custom_req.category
                else:
                    custom_req.category = Category.objects.filter(name__iexact=str(cat_id)).first() or custom_req.category
        if 'metal_alloy' in data or 'metal_alloy_id' in data:
            metal_id = data.get('metal_alloy') or data.get('metal_alloy_id')
            if metal_id:
                if str(metal_id).isdigit():
                    custom_req.metal_alloy = MetalAlloy.objects.filter(id=int(metal_id)).first() or custom_req.metal_alloy
                else:
                    custom_req.metal_alloy = MetalAlloy.objects.filter(name__iexact=str(metal_id)).first() or custom_req.metal_alloy
        if 'ring_size' in data:
            custom_req.ring_size = data.get('ring_size', '')
        if 'ring_size_standard' in data:
            custom_req.ring_size_standard = data.get('ring_size_standard', 'US')
        if 'target_weight_grams' in data:
            val = data.get('target_weight_grams')
            custom_req.target_weight_grams = Decimal(str(val)) if val else None
        if 'needed_by_date' in data:
            custom_req.needed_by_date = data.get('needed_by_date') or None
        if 'budget_range' in data:
            custom_req.budget_range = data.get('budget_range', '')
        if 'status' in data and data['status']:
            custom_req.status = data['status']
        if 'agreed_price' in data and data['agreed_price'] is not None:
            try:
                custom_req.agreed_price = Decimal(str(data['agreed_price']))
            except Exception:
                pass
        if 'advance_payment_percentage' in data and data['advance_payment_percentage'] not in [None, '']:
            try:
                adv_val = round(min(100.0, max(1.0, float(data['advance_payment_percentage']))), 2)
                custom_req.advance_payment_percentage = Decimal(str(adv_val))
            except Exception:
                pass
        if 'admin_call_notes' in data:
            custom_req.admin_call_notes = data.get('admin_call_notes', '')

        custom_req.save()

        # Sync back to linked order if any
        if hasattr(custom_req, 'order') and custom_req.order:
            ord_obj = custom_req.order
            if 'agreed_price' in data and data['agreed_price'] is not None:
                try:
                    ord_obj.total_price = Decimal(str(data['agreed_price']))
                    ord_obj.staff_payout_price = ord_obj.calculate_staff_payout()
                except Exception:
                    pass
            if 'admin_call_notes' in data:
                ord_obj.admin_call_notes = data.get('admin_call_notes', '')
            ord_obj.save()

        return Response(CustomRequestSerializer(custom_req, context={'request': request}).data)

    # CANCEL / REJECT CUSTOM REQUEST (CLIENT OR ADMIN)
    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='cancel')
    def cancel_request(self, request, pk=None):
        custom_req = self.get_object()
        user = request.user
        is_admin = getattr(user, 'role', None) in ['admin', 'staff'] or user.is_staff or user.is_superuser
        if not is_admin and custom_req.client_id != user.id:
            return Response({"error": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)

        reason = request.data.get('reason', 'Cancelled by Customer' if not is_admin else 'Cancelled by Studio Super Admin.')
        custom_req.status = CustomRequest.Status.REJECTED
        actor_label = "Admin" if is_admin else "Customer"
        stamp = f"\n[🚫 Cancelled by {actor_label} ({timezone.now().strftime('%d %b %H:%M')})]: {reason}"
        if custom_req.admin_call_notes:
            custom_req.admin_call_notes += stamp
        else:
            custom_req.admin_call_notes = stamp.strip()
        custom_req.save(update_fields=['status', 'admin_call_notes'])

        if hasattr(custom_req, 'order') and custom_req.order:
            custom_req.order.status = Order.Status.CANCELLED
            custom_req.order.save(update_fields=['status'])
            OrderMilestone.objects.create(
                order=custom_req.order,
                stage=f"Custom Request & Order Cancelled by {actor_label}: {reason[:120]}"
            )

        return Response({
            "message": f"Custom Request #{custom_req.id} cancelled.",
            "request": CustomRequestSerializer(custom_req, context={'request': request}).data
        })

    # ADMIN OR CLIENT (IF UNCONFIRMED) PERMANENTLY DELETE CUSTOM REQUEST
    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        is_admin = getattr(request.user, 'role', '') == 'admin' or getattr(request.user, 'is_superuser', False)
        is_owner = instance.client_id == request.user.id
        if not is_admin and not is_owner:
            return Response({"error": "Forbidden. You do not have permission to delete this request."}, status=status.HTTP_403_FORBIDDEN)

        order = getattr(instance, 'order', None)
        if not is_admin and order is not None:
            confirmed_statuses = {
                Order.Status.IN_DESIGN,
                Order.Status.WITH_DESIGNER,
                Order.Status.PENDING_REVIEW,
                Order.Status.PREVIEW_READY,
                Order.Status.REVISION_REQUESTED,
                Order.Status.PENDING_FINAL_PAYMENT,
                Order.Status.COMPLETED,
            }
            if order.advance_paid or order.balance_paid or order.status in confirmed_statuses:
                return Response(
                    {"error": "Confirmed or completed orders cannot be deleted."},
                    status=status.HTTP_403_FORBIDDEN
                )

        req_id = instance.id
        try:
            try:
                if order:
                    if not is_admin:
                        order.is_deleted = True
                        order.save(update_fields=['is_deleted'])
                    order.custom_request = None
                    order.save(update_fields=['custom_request'])
            except Exception:
                pass
            instance.delete()
            return Response({"message": f"Custom Request #{req_id} deleted."}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": f"Failed to delete request: {str(e)}"}, status=status.HTTP_400_BAD_REQUEST)



class OrderViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]

    def get_permissions(self):
        if self.action in [
            'download_deliverable_staff_admin',
            'public_preview',
            'public_preview_download',
            'public_preview_approve',
            'public_preview_request_revision',
        ]:
            return [permissions.AllowAny()]
        return super().get_permissions()

    def get_serializer_class(self):
        user = self.request.user
        if getattr(user, 'role', None) == 'staff':
            return StaffOrderSerializer
        elif getattr(user, 'role', None) in ['admin', 'staff_manager'] or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False):
            return AdminOrderSerializer
        return ClientOrderSerializer

    def get_queryset(self):
        from .services import cleanup_expired_unpaid_custom_orders
        try:
            cleanup_expired_unpaid_custom_orders()
        except Exception:
            pass

        user = self.request.user
        queryset = Order.objects.all().select_related('client', 'assigned_staff', 'product', 'custom_request', 'file_edit_request').prefetch_related('milestones', 'deliverables', 'payment_stages')

        if not user or not user.is_authenticated:
            raw_token = self.request.query_params.get('token')
            if raw_token:
                try:
                    from rest_framework_simplejwt.authentication import JWTAuthentication
                    validated = JWTAuthentication().get_validated_token(raw_token)
                    user = JWTAuthentication().get_user(validated)
                    self.request.user = user
                except Exception:
                    pass

        if not user or not user.is_authenticated:
            return Order.objects.none()

        role = getattr(user, 'role', None)
        is_admin_user = (role in ['admin', 'staff_manager'] or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False))

        if role == 'staff':
            # Staff only sees non-deleted orders assigned to them
            return queryset.filter(assigned_staff=user, is_deleted=False).order_by('-created_at')
        elif is_admin_user:
            is_manager_only = is_staff_manager_user(user)
            # If admin is accessing a detail URL (retrieve / destroy), allow so soft-deleted order can be inspected/managed
            if (getattr(self, 'detail', False) or self.action in ['retrieve', 'destroy']) and not is_manager_only:
                return queryset.order_by('-created_at')

            search_val = (
                self.request.query_params.get('search') or
                self.request.query_params.get('q') or
                self.request.query_params.get('order_number') or
                self.request.query_params.get('order_id')
            )
            if search_val:
                search_val = str(search_val).strip()
                import re
                digits_matches = re.findall(r'\d+', search_val)
                upper_val = search_val.upper()

                if digits_matches:
                    # In SCS-2026-0001, the order ID is the trailing digits: 0001 -> 1
                    # In ORD-1, REQ #1, FILE #1, #1, 1, trailing digits give the target number
                    target_num = int(digits_matches[-1])

                    if 'REQ' in upper_val:
                        # Exact search by linked CustomRequest ID, FileEditRequest ID, or Order ID (includes soft-deleted order for admin)
                        return queryset.filter(
                            Q(custom_request_id=target_num) |
                            Q(file_edit_request_id=target_num) |
                            Q(id=target_num)
                        ).order_by('-created_at')
                    elif 'FILE' in upper_val or 'EDIT' in upper_val:
                        return queryset.filter(
                            Q(file_edit_request_id=target_num) |
                            Q(id=target_num)
                        ).order_by('-created_at')
                    elif (
                        upper_val.startswith('SCS') or
                        upper_val.startswith('ORD') or
                        upper_val.startswith('#') or
                        search_val.isdigit()
                    ):
                        return queryset.filter(
                            Q(id=target_num) |
                            Q(custom_request_id=target_num) |
                            Q(file_edit_request_id=target_num)
                        ).order_by('-created_at')
                else:
                    # General search across client name, email, product, or description (excludes deleted orders)
                    if is_manager_only:
                        return queryset.filter(
                            Q(client__username__icontains=search_val) |
                            Q(client__first_name__icontains=search_val) |
                            Q(client__last_name__icontains=search_val) |
                            Q(custom_request__contact_name__icontains=search_val) |
                            Q(custom_request__description__icontains=search_val) |
                            Q(product__title__icontains=search_val),
                            is_deleted=False
                        ).order_by('-created_at')
                    return queryset.filter(
                        Q(client__email__icontains=search_val) |
                        Q(client__username__icontains=search_val) |
                        Q(client__first_name__icontains=search_val) |
                        Q(client__last_name__icontains=search_val) |
                        Q(custom_request__contact_name__icontains=search_val) |
                        Q(custom_request__contact_email__icontains=search_val) |
                        Q(custom_request__contact_phone__icontains=search_val) |
                        Q(custom_request__description__icontains=search_val) |
                        Q(product__title__icontains=search_val),
                        is_deleted=False
                    ).order_by('-created_at')

            # General admin listing: strictly exclude deleted orders and unpaid awaiting-payment custom orders
            include_unpaid = str(self.request.query_params.get('include_unpaid', '')).lower() in ['1', 'true', 'yes']
            qs = queryset.filter(is_deleted=False)
            if not include_unpaid:
                qs = qs.exclude(
                    order_type=Order.OrderType.CUSTOM,
                    status=Order.Status.AWAITING_PAYMENT,
                    advance_paid=False,
                    balance_paid=False,
                )
            return qs.order_by('-created_at')
        
        # All authenticated clients/customers see their own non-deleted orders
        return queryset.filter(client=user, is_deleted=False).order_by('-created_at')

    # STAGE 6 — JOB POOL FOR ELIGIBLE STAFF (PRICE STRIPPED)
    @action(detail=False, methods=['get'], permission_classes=[IsStaff], url_path='pool')
    def pool(self, request):
        from .services import cleanup_expired_unpaid_custom_orders
        try:
            cleanup_expired_unpaid_custom_orders()
        except Exception:
            pass

        staff_profile = getattr(request.user, 'staff_profile', None)
        max_jobs = staff_profile.max_concurrent_jobs if staff_profile else 2

        current_load = Order.objects.filter(
            assigned_staff=request.user,
            status=Order.Status.WITH_DESIGNER,
            is_deleted=False
        ).count()

        # Capacity check: Staff at capacity NEVER see jobs in pool
        if current_load >= max_jobs:
            return Response({
                "message": "You are currently at your maximum concurrent job limit.",
                "current_load": current_load,
                "max_concurrent_jobs": max_jobs,
                "pool_orders": []
            })

        # Auto-sync any existing FileEditRequests in AGREED state into staff job pool
        try:
            from apps.file_edits.models import FileEditRequest
            from apps.file_edits.services import sync_file_edit_to_order_pool
            agreed_file_edits = FileEditRequest.objects.filter(status=FileEditRequest.Status.AGREED)
            for fe in agreed_file_edits:
                sync_file_edit_to_order_pool(fe)
        except Exception as fe_sync_err:
            logger.warning(f"Error auto-syncing agreed file edits into pool: {fe_sync_err}")

        # Only release PAID custom orders (advance_paid=True) or agreed file edits to IN_DESIGN
        Order.objects.filter(
            custom_request__status=CustomRequest.Status.AGREED,
            advance_paid=True,
            assigned_staff__isnull=True,
            status=Order.Status.AWAITING_PAYMENT,
            is_deleted=False
        ).update(status=Order.Status.IN_DESIGN, unassigned_since=timezone.now())

        Order.objects.filter(
            file_edit_request__status=FileEditRequest.Status.AGREED,
            assigned_staff__isnull=True,
            status=Order.Status.AWAITING_PAYMENT,
            is_deleted=False
        ).update(status=Order.Status.IN_DESIGN, unassigned_since=timezone.now())

        # Ensure any pool orders with total_price <= 500 have currency='USD' and proper staff_payout_price
        for o in Order.objects.filter(status=Order.Status.IN_DESIGN, assigned_staff__isnull=True, is_deleted=False):
            t_price = float(o.total_price or 0.0)
            if 0 < t_price <= 500:
                comm = float(o.admin_commission_percentage if o.admin_commission_percentage is not None else 20.00)
                expected_payout = round(t_price * (100.0 - comm) / 100.0, 2)
                curr_payout = float(o.staff_payout_price or 0.0)
                if o.currency != 'USD' or curr_payout < 1.0 or abs(curr_payout - expected_payout) > 0.01:
                    o.currency = 'USD'
                    o.staff_payout_price = expected_payout
                    o.original_price_usd = t_price
                    o.exchange_rate = get_usd_to_inr_rate()
                    o.save(update_fields=['currency', 'staff_payout_price', 'original_price_usd', 'exchange_rate'])

        pool_orders = Order.objects.filter(
            status=Order.Status.IN_DESIGN,
            assigned_staff__isnull=True,
            is_deleted=False
        ).filter(
            Q(order_type=Order.OrderType.FILE_EDIT)
            | Q(advance_paid=True)
            | Q(balance_paid=True)
            | Q(payment_stages__status='paid')
            | Q(custom_request__request_mode='direct')
        ).distinct().order_by('unassigned_since', '-created_at')

        # Use StaffOrderSerializer (Price completely absent)
        serializer = StaffOrderSerializer(pool_orders, many=True, context={'request': request})
        return Response({
            "current_load": current_load,
            "max_concurrent_jobs": max_jobs,
            "pool_orders": serializer.data
        })

    # STAGE 7 — FIRST-ACCEPT-WINS (DEADLINE CLOCK STARTS AT ACCEPTANCE)
    @action(detail=True, methods=['post'], permission_classes=[IsStaff], url_path='accept')
    def accept_job(self, request, pk=None):
        order = accept_order(pk, request.user)
        return Response(StaffOrderSerializer(order, context={'request': request}).data)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        if getattr(instance, 'is_deleted', False) and getattr(request.user, 'role', '') != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        if request.user.role == 'staff' and instance.assigned_staff and instance.assigned_staff != request.user:
            return Response({"error": "Forbidden. You are not the assigned staff member for this order."}, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(instance)
        return Response(serializer.data)

    # STAGE 8 — CRAFTSMAN MILESTONE STEPPER RECORDING
    @action(detail=True, methods=['post'], permission_classes=[IsStaff], url_path='milestone')
    def add_milestone(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        if order.assigned_staff and order.assigned_staff != request.user and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. You are not assigned to this order."}, status=status.HTTP_403_FORBIDDEN)

        if not order.assigned_staff and request.user.is_authenticated:
            order.assigned_staff = request.user
            order.save(update_fields=['assigned_staff'])

        stage = request.data.get('stage')
        if not stage:
            return Response({"error": "Milestone stage name is required."}, status=status.HTTP_400_BAD_REQUEST)

        milestone_obj = OrderMilestone.objects.create(order=order, stage=stage)
        return Response(StaffOrderSerializer(order, context={'request': request}).data)

    # STAGE 9 — STAFF UPLOADS COMPLETED WORK (JPG PREVIEW + CAD FILES)
    @action(detail=True, methods=['post'], permission_classes=[IsStaffOrAdmin], url_path='deliverables')
    def upload_deliverable_file(self, request, pk=None):
        return self.upload_deliverable(request, pk)

    # STAFF MANAGER DIRECTLY ASSIGNED WORKBENCH ORDERS
    @action(detail=False, methods=['get'], permission_classes=[IsStaffManager], url_path='my-assigned')
    def my_assigned(self, request):
        qs = (
            Order.objects.filter(assigned_staff=request.user, is_deleted=False)
            .select_related('client', 'assigned_staff', 'product', 'custom_request', 'file_edit_request')
            .prefetch_related('milestones', 'deliverables', 'revision_requests')
            .order_by('-created_at')
        )
        return Response(StaffOrderSerializer(qs, many=True, context={'request': request}).data)

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='gdrive-upload-session')
    def gdrive_upload_session(self, request, pk=None):
        """
        Initiates a direct Google Drive resumable upload session for custom order deliverables.
        Allows staff to directly stream large CAD files (.3dm, .stl, .zip, .mp4, etc.) to Google Drive
        with zero server RAM / buffer consumption.
        """
        if not (getattr(request.user, 'role', None) in ['staff', 'admin', 'staff_manager'] or getattr(request.user, 'is_superuser', False)):
            return Response({"error": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        is_same_staff = (
            order.assigned_staff == request.user or
            (order.assigned_staff and order.assigned_staff.email and request.user.email and
             order.assigned_staff.email.split('@')[0].replace('0', '') == request.user.email.split('@')[0].replace('0', ''))
        )
        if order.assigned_staff and not is_same_staff and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. You are not assigned to this order."}, status=status.HTTP_403_FORBIDDEN)

        if not order.assigned_staff and request.user.is_authenticated:
            order.assigned_staff = request.user
            order.save(update_fields=['assigned_staff'])

        filename = request.data.get('filename', '').strip()
        file_type = str(request.data.get('file_type', '3dm')).lower().strip()
        file_size = request.data.get('file_size')
        mime_type = request.data.get('mime_type', 'application/octet-stream')

        if not filename or not file_type or not file_size:
            return Response({"error": "filename, file_type, and file_size are required."}, status=status.HTTP_400_BAD_REQUEST)

        if file_type not in ['3dm', 'stl', 'render', 'video', 'zip']:
            return Response({"error": "Invalid file_type. Must be 3dm, stl, render, video, or zip."}, status=status.HTTP_400_BAD_REQUEST)

        # Validate file extension
        ext = os.path.splitext(filename)[1].lower().lstrip('.')
        valid_exts = {
            '3dm': ['3dm', 'rhino'],
            'stl': ['stl'],
            'render': ['jpg', 'jpeg', 'png', 'webp'],
            'video': ['mp4', 'webm', 'mov', 'mkv'],
            'zip': ['zip', 'rar', '7z', 'tar', 'gz']
        }
        allowed = valid_exts.get(file_type, [])
        if allowed and ext not in allowed:
            return Response({
                "error": f"Invalid file type '.{ext}' for {file_type.upper()} slot. Expected format: {', '.join(allowed)}"
            }, status=status.HTTP_400_BAD_REQUEST)

        from apps.core.gdrive_service import (
            create_resumable_upload_session,
            GoogleDriveError,
            GoogleDriveAuthError,
            GoogleDriveQuotaError,
            GoogleDrivePermissionError,
            GoogleDriveNotFoundError
        )

        origin = request.META.get('HTTP_ORIGIN')
        clean_filename = f"ord_{order.id}_v{order.current_version}_{file_type}_{os.path.basename(filename)}"

        try:
            session_uri = create_resumable_upload_session(
                filename=clean_filename,
                mime_type=mime_type,
                size=int(file_size),
                origin=origin
            )
            return Response({
                "session_uri": session_uri,
                "order_id": order.id,
                "file_type": file_type,
                "filename": filename,
                "clean_filename": clean_filename,
                "file_size": file_size
            }, status=status.HTTP_200_OK)
        except GoogleDriveAuthError as e:
            return Response({"error": str(e), "code": "gdrive_auth_required", "fallback_to_local": True}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except GoogleDriveQuotaError as e:
            return Response({"error": str(e), "code": "gdrive_quota_exceeded", "fallback_to_local": True}, status=status.HTTP_507_INSUFFICIENT_STORAGE)
        except GoogleDrivePermissionError as e:
            return Response({"error": str(e), "code": "gdrive_permission_denied", "fallback_to_local": True}, status=status.HTTP_403_FORBIDDEN)
        except GoogleDriveNotFoundError as e:
            return Response({"error": str(e), "code": "gdrive_folder_not_found", "fallback_to_local": True}, status=status.HTTP_404_NOT_FOUND)
        except GoogleDriveError as e:
            return Response({"error": str(e), "code": "gdrive_error", "fallback_to_local": True}, status=status.HTTP_502_BAD_GATEWAY)
        except Exception as e:
            logger.exception("Unexpected error creating Google Drive upload session: %s", e)
            return Response({"error": str(e), "code": "gdrive_unavailable", "fallback_to_local": True}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['post'], permission_classes=[IsStaffOrAdmin], url_path='gdrive-upload-complete')
    def gdrive_upload_complete(self, request, pk=None):
        """
        Finalizes an order deliverable after client browser has uploaded the file directly to Google Drive.
        Registers the drive_file_id in OrderDeliverable and updates version history.
        """
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        is_same_staff = (
            order.assigned_staff == request.user or
            (order.assigned_staff and order.assigned_staff.email and request.user.email and
             order.assigned_staff.email.split('@')[0].replace('0', '') == request.user.email.split('@')[0].replace('0', ''))
        )
        if order.assigned_staff and not is_same_staff and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. You are not assigned to this order."}, status=status.HTTP_403_FORBIDDEN)

        if not order.assigned_staff and request.user.is_authenticated:
            order.assigned_staff = request.user
            order.save(update_fields=['assigned_staff'])

        drive_file_id = request.data.get('drive_file_id', '').strip()
        file_type = str(request.data.get('file_type', '3dm')).lower().strip()
        original_filename = request.data.get('original_filename', '').strip()
        file_size = request.data.get('file_size')

        if not drive_file_id or not file_type:
            return Response({"error": "drive_file_id and file_type are required."}, status=status.HTTP_400_BAD_REQUEST)

        if file_type not in ['3dm', 'stl', 'render', 'video', 'zip']:
            return Response({"error": "Invalid file_type."}, status=status.HTTP_400_BAD_REQUEST)

        # Verify Google Drive file metadata if possible
        actual_size = int(file_size or 0)
        try:
            from apps.core.gdrive_service import get_file_metadata
            meta = get_file_metadata(drive_file_id)
            if meta and meta.get('size'):
                actual_size = int(meta['size'])
            if not original_filename and meta and meta.get('name'):
                original_filename = meta['name']
        except Exception as meta_err:
            logger.warning("Could not fetch Google Drive file metadata for %s: %s", drive_file_id, meta_err)

        with transaction.atomic():
            # Allow multiple render images per version; replace single-slot CAD/video/archive files
            if file_type != 'render':
                OrderDeliverable.objects.filter(order=order, file_type=file_type, version=order.current_version).delete()

            deliverable = OrderDeliverable.objects.create(
                order=order,
                file_type=file_type,
                version=order.current_version,
                storage_provider='gdrive',
                drive_file_id=drive_file_id,
                original_filename=original_filename or f"ord_{order.id}_v{order.current_version}_{file_type}",
                file_size_bytes=actual_size if actual_size > 0 else None
            )
            if file_type == 'render' and order.preview_image:
                order.preview_image = None
                order.save(update_fields=['preview_image'])

        return Response(StaffOrderSerializer(order, context={'request': request}).data)

    @action(detail=True, methods=['delete'], permission_classes=[permissions.IsAuthenticated], url_path=r'deliverables/(?P<del_id>\d+)')
    def delete_deliverable(self, request, pk=None, del_id=None):
        if not (getattr(request.user, 'role', None) in ['staff', 'admin', 'staff_manager'] or getattr(request.user, 'is_superuser', False)):
            return Response({"error": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        order = self.get_object()
        if is_staff_manager_user(request.user) and order.assigned_staff != request.user:
            return Response({"error": "Forbidden. You are not assigned to this order."}, status=status.HTTP_403_FORBIDDEN)
        deliverable = OrderDeliverable.objects.filter(id=del_id, order=order).first()
        if not deliverable:
            return Response({"error": "Deliverable not found."}, status=status.HTTP_404_NOT_FOUND)
        deleted_type = deliverable.file_type
        deliverable.delete()
        if deleted_type == 'render':
            latest_render = (
                order.deliverables.filter(file_type='render')
                .exclude(file='')
                .exclude(file__isnull=True)
                .order_by('-version', '-uploaded_at', '-id')
                .first()
            )
            order.preview_image = latest_render.file if latest_render else None
            order.save(update_fields=['preview_image'])
        return Response(StaffOrderSerializer(order, context={'request': request}).data)

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='upload-deliverable')
    def upload_deliverable(self, request, pk=None):
        if not (getattr(request.user, 'role', None) in ['staff', 'admin', 'staff_manager'] or getattr(request.user, 'is_superuser', False)):
            return Response({"error": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        is_same_staff = (
            order.assigned_staff == request.user or
            (order.assigned_staff and order.assigned_staff.email and request.user.email and
             order.assigned_staff.email.split('@')[0].replace('0', '') == request.user.email.split('@')[0].replace('0', ''))
        )
        if order.assigned_staff and not is_same_staff and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. You are not assigned to this order."}, status=status.HTTP_403_FORBIDDEN)

        if not order.assigned_staff and request.user.is_authenticated:
            order.assigned_staff = request.user
            order.save(update_fields=['assigned_staff'])

        file_obj = request.FILES.get('file') or request.FILES.get('preview_image')
        file_type = str(request.data.get('file_type', '3dm')).lower()

        if not file_obj:
            return Response({"error": "No file attached."}, status=status.HTTP_400_BAD_REQUEST)

        if not file_type or file_type not in ['3dm', 'stl', 'render', 'video', 'zip']:
            return Response({"error": "Invalid or missing file_type. Must be 3dm, stl, render, video, or zip."}, status=status.HTTP_400_BAD_REQUEST)

        # File extension validation
        ext = file_obj.name.split('.')[-1].lower() if '.' in file_obj.name else ''
        valid_exts = {
            '3dm': ['3dm', 'rhino'],
            'stl': ['stl'],
            'render': ['jpg', 'jpeg', 'png', 'webp'],
            'video': ['mp4', 'webm', 'mov', 'mkv'],
            'zip': ['zip', 'rar', '7z', 'tar', 'gz']
        }
        allowed = valid_exts.get(file_type, [])
        if allowed and ext not in allowed:
            return Response({
                "error": f"Invalid file type '.{ext}' for {file_type.upper()} slot. Expected format: {', '.join(allowed)}"
            }, status=status.HTTP_400_BAD_REQUEST)

        file_size_bytes = getattr(file_obj, 'size', None)

        with transaction.atomic():
            # Allow multiple render images per version; replace single-slot CAD/video/archive files
            if file_type != 'render':
                OrderDeliverable.objects.filter(order=order, file_type=file_type, version=order.current_version).delete()

            deliverable = OrderDeliverable(
                order=order,
                file_type=file_type,
                version=order.current_version,
                original_filename=file_obj.name,
                file_size_bytes=file_size_bytes
            )

            # Check if CAD storage should stream to Google Drive
            use_gdrive = (
                getattr(settings, 'CAD_STORAGE_BACKEND', 'local') == 'gdrive' or
                (file_size_bytes and file_size_bytes >= 15 * 1024 * 1024)
            )

            gdrive_uploaded = False
            if use_gdrive and file_type in ['3dm', 'stl', 'zip', 'video']:
                try:
                    from apps.core.gdrive_service import upload_file_from_stream
                    clean_name = f"ord_{order.id}_v{order.current_version}_{file_type}_{file_obj.name}"
                    mime = getattr(file_obj, 'content_type', 'application/octet-stream')
                    g_meta = upload_file_from_stream(
                        file_handle=file_obj,
                        filename=clean_name,
                        mime_type=mime
                    )
                    deliverable.storage_provider = 'gdrive'
                    deliverable.drive_file_id = g_meta.get('id')
                    deliverable.file_size_bytes = int(g_meta.get('size') or file_size_bytes or 0)
                    gdrive_uploaded = True
                except Exception as g_err:
                    logger.warning("Stream upload to Google Drive failed, using local protected storage: %s", g_err)

            if not gdrive_uploaded:
                deliverable.storage_provider = 'local'
                if file_type in ['3dm', 'stl', 'zip']:
                    from apps.catalog.models import protected_cad_storage
                    saved_name = protected_cad_storage.save(f"orders/deliverables/ord_{order.id}_v{order.current_version}_{file_type}_{file_obj.name}", file_obj)
                    deliverable.file.name = saved_name
                else:
                    deliverable.file = file_obj

            deliverable.save()

            # Handle Render Preview
            if file_type == 'render' and deliverable.file:
                order.preview_image = deliverable.file
                order.save(update_fields=['preview_image'])

        return Response(StaffOrderSerializer(order, context={'request': request}).data)

    # STAFF & ADMIN DELIVERABLE INSPECTION DOWNLOAD
    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny], url_path='deliverables/(?P<deliverable_id>[0-9]+)/download')
    def download_deliverable_staff_admin(self, request, pk=None, deliverable_id=None):
        try:
            order = Order.objects.select_related('assigned_staff').get(pk=pk)
        except Order.DoesNotExist:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        user = request.user

        # Support token authentication from query param or Authorization header
        if not user or not user.is_authenticated:
            raw_token = request.query_params.get('token')
            if not raw_token:
                auth_hdr = request.headers.get('Authorization', '')
                if auth_hdr.startswith('Bearer '):
                    raw_token = auth_hdr.split('Bearer ')[1].strip()

            if raw_token:
                try:
                    from rest_framework_simplejwt.authentication import JWTAuthentication
                    validated = JWTAuthentication().get_validated_token(raw_token)
                    user = JWTAuthentication().get_user(validated)
                except Exception:
                    user = None

        is_admin = user and (getattr(user, 'role', None) in ['admin', 'staff_manager'] or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False))
        if getattr(order, 'is_deleted', False) and not is_admin:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        is_assigned = user and (order.assigned_staff == user)
        if not (is_admin or is_assigned):
            return Response({"error": "Forbidden. Only assigned staff or studio admins may inspect CAD deliverables."}, status=status.HTTP_403_FORBIDDEN)

        deliverable = order.deliverables.filter(id=deliverable_id).first()
        if not deliverable:
            return Response({"error": "Deliverable not found."}, status=status.HTTP_404_NOT_FOUND)

        return self._stream_deliverable_response(order, deliverable, inline=False)

    def _stream_deliverable_response(self, order, deliverable, inline=False):
        disposition = 'inline' if inline else 'attachment'

        # 1. Google Drive Streaming
        if deliverable.storage_provider == 'gdrive' and deliverable.drive_file_id:
            try:
                from apps.core.gdrive_service import stream_file
                clean_filename = deliverable.original_filename or f"ord_{order.id}_{deliverable.file_type}"
                content_type = 'application/octet-stream'
                if clean_filename.lower().endswith('.mp4') or deliverable.file_type == 'video':
                    content_type = 'video/mp4'
                elif clean_filename.lower().endswith('.stl'):
                    content_type = 'model/stl'
                elif clean_filename.lower().endswith(('.jpg', '.jpeg')):
                    content_type = 'image/jpeg'
                elif clean_filename.lower().endswith('.png'):
                    content_type = 'image/png'
                elif clean_filename.lower().endswith('.zip'):
                    content_type = 'application/zip'

                response = StreamingHttpResponse(
                    stream_file(deliverable.drive_file_id),
                    content_type=content_type
                )
                response['Content-Disposition'] = f'{disposition}; filename="{clean_filename}"'
                response['Access-Control-Expose-Headers'] = 'Content-Disposition'
                return response
            except Exception as e:
                logger.error("Error streaming deliverable from Google Drive: %s", e)
                return Response({"error": f"Unable to stream deliverable from Google Drive: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # 2. Local Storage
        if not deliverable.file:
            return Response({"error": "Deliverable file not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            from apps.catalog.models import protected_cad_storage
            if protected_cad_storage.exists(deliverable.file.name):
                file_handle = protected_cad_storage.open(deliverable.file.name, 'rb')
            else:
                file_handle = deliverable.file.open('rb')

            raw_filename = os.path.basename(deliverable.file.name)
            clean_filename = deliverable.original_filename or raw_filename
            prefix = f"ord_{order.id}_{deliverable.file_type}_"
            if clean_filename.startswith(prefix):
                clean_filename = clean_filename[len(prefix):]
            elif clean_filename.startswith(f"ord_{order.id}_"):
                clean_filename = clean_filename[len(f"ord_{order.id}_"):]

            content_type = 'application/octet-stream'
            if clean_filename.lower().endswith('.mp4') or deliverable.file_type == 'video':
                content_type = 'video/mp4'
            elif clean_filename.lower().endswith('.stl'):
                content_type = 'model/stl'
            elif clean_filename.lower().endswith(('.jpg', '.jpeg')):
                content_type = 'image/jpeg'
            elif clean_filename.lower().endswith('.png'):
                content_type = 'image/png'
            elif clean_filename.lower().endswith('.zip'):
                content_type = 'application/zip'

            response = FileResponse(file_handle, content_type=content_type)
            response['Content-Disposition'] = f'{disposition}; filename="{clean_filename}"'
            response['Access-Control-Expose-Headers'] = 'Content-Disposition'
            return response
        except Exception as e:
            return Response({"error": f"Unable to stream deliverable: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    # SUBMIT & COMPLETE JOB ACTION (Pending Admin QC or Final Handover)
    @action(detail=True, methods=['post'], permission_classes=[IsStaffOrAdmin], url_path='complete')
    def complete_order_action(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)

        # If order hasn't passed QC yet and has no deliverables, submit for review
        if not order.quality_approved and order.status != Order.Status.PREVIEW_READY:
            return self.submit_for_review(request, pk)

        # Whole process completed: mark order completed, free the staff slot, and record handover
        order.status = Order.Status.COMPLETED
        order.handed_over_at = timezone.now()
        order.save(update_fields=['status', 'handed_over_at'])

        OrderMilestone.objects.create(
            order=order,
            stage=f"CAD Order #{order.id} Fully Completed & Handed Over"
        )

        if order.assigned_staff:
            try:
                from apps.payments.services import credit_staff_for_approved_order
                credit_staff_for_approved_order(order, actor=request.user)
            except Exception:
                pass

        return Response({
            "message": f"Order #{order.id} marked as completed. Workbench slot cleared.",
            "status": "completed",
            "order": StaffOrderSerializer(order, context={'request': request}).data
        })

    # ADMIN EXPLICIT MARK COMPLETED
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='mark-complete')
    def mark_complete(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)

        order.status = Order.Status.COMPLETED
        order.quality_approved = True
        order.handed_over_at = timezone.now()
        order.save(update_fields=['status', 'quality_approved', 'handed_over_at'])

        OrderMilestone.objects.create(
            order=order,
            stage=f"Order Marked Completed by Studio Super Admin"
        )

        if order.assigned_staff:
            try:
                from apps.payments.services import credit_staff_for_approved_order
                credit_staff_for_approved_order(order, actor=request.user)
            except Exception:
                pass

        return Response({
            "message": f"Order #{order.id} has been marked completed by Admin.",
            "status": "completed"
        })

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='submit-for-review')
    def submit_for_review(self, request, pk=None):
        if not (getattr(request.user, 'role', None) in ['staff', 'admin', 'staff_manager'] or getattr(request.user, 'is_superuser', False)):
            return Response({"error": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)
        is_same_staff = (
            order.assigned_staff == request.user or
            (order.assigned_staff and order.assigned_staff.email and request.user.email and
             order.assigned_staff.email.split('@')[0].replace('0', '') == request.user.email.split('@')[0].replace('0', ''))
        )
        if order.assigned_staff and not is_same_staff and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. You are not assigned to this order."}, status=status.HTTP_403_FORBIDDEN)

        if not order.assigned_staff and request.user.is_authenticated:
            order.assigned_staff = request.user

        # Require at least one .3DM or .STL file, OR a .ZIP archive containing all deliverables
        has_cad_or_zip = order.deliverables.filter(file_type__in=['3dm', 'stl', 'zip']).exists()
        if not has_cad_or_zip:
            return Response(
                {
                    "error": "Please upload at least one .3DM or .STL CAD file (or a .ZIP package containing all files) before submitting for QA review."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        order.status = Order.Status.PENDING_REVIEW
        order.save(update_fields=['status', 'assigned_staff'])

        OrderMilestone.objects.create(
            order=order,
            stage=f"CAD Deliverables v{order.current_version} Submitted for Admin QC"
        )

        # Mark any open revision requests as in_progress
        order.revision_requests.filter(status=RevisionRequest.Status.OPEN).update(status=RevisionRequest.Status.IN_PROGRESS)

        from apps.accounts.models import User
        for admin_user in User.objects.filter(role=User.Role.ADMIN):
            create_notification(
                recipient=admin_user,
                title=f"Quality Review Needed: Order #{order.id} (v{order.current_version})",
                body=f"Staff member {request.user.username} submitted Order #{order.id} (v{order.current_version}) for Admin QC review.",
                notification_type="quality_review",
                related_order=order
            )

        return Response(StaffOrderSerializer(order, context={'request': request}).data)

    # PUBLIC RENDER PREVIEW (Short link /p/<id> for WhatsApp sharing)
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='whatsapp-share-link')
    def whatsapp_share_link(self, request, pk=None):
        from django.core import signing
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        raw_ids = request.data.get('deliverable_ids', [])
        if not isinstance(raw_ids, list) or not raw_ids:
            return Response({"error": "Please select at least one deliverable to share."}, status=status.HTTP_400_BAD_REQUEST)

        clean_ids = [int(i) for i in raw_ids if str(i).isdigit()]
        valid_ids = list(order.deliverables.filter(id__in=clean_ids).values_list('id', flat=True))
        if not valid_ids:
            return Response({"error": "No matching deliverables found for this order."}, status=status.HTTP_400_BAD_REQUEST)

        token = signing.dumps({"order_id": order.id, "ids": valid_ids}, salt="shiuli-wa-share")
        return Response({"share_token": token, "count": len(valid_ids)})

    def _authorize_public_preview(self, request, order):
        """Authorize access to /public-preview/ via a valid signed ?s= token bound to order.id,
        or an authenticated admin/staff/order-owner session."""
        from django.core import signing
        share_token = request.query_params.get('s', '').strip()
        if share_token:
            try:
                payload = signing.loads(share_token, salt="shiuli-wa-share", max_age=60 * 60 * 24 * 30)
            except Exception:
                return None, Response({"error": "Invalid or expired preview link."}, status=status.HTTP_403_FORBIDDEN)
            if payload.get("order_id") != order.id:
                return None, Response({"error": "This preview link does not match this order."}, status=status.HTTP_403_FORBIDDEN)
            return payload, None

        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            is_admin_or_staff = getattr(user, 'role', None) in ('admin', 'staff') or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False)
            if is_admin_or_staff or (order.client_id and order.client_id == user.id):
                return {"order_id": order.id, "ids": None}, None

        return None, Response(
            {"error": "This preview link is private. Please open the exact link shared by Shiuli CAD Studio."},
            status=status.HTTP_403_FORBIDDEN,
        )

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny], url_path='public-preview/download/(?P<deliverable_id>[^/.]+)')
    def public_preview_download(self, request, pk=None, deliverable_id=None):
        order = Order.objects.filter(id=pk, is_deleted=False).first()
        if not order:
            return Response({"error": "Order preview not found."}, status=status.HTTP_404_NOT_FOUND)

        payload, err_resp = self._authorize_public_preview(request, order)
        if err_resp:
            return err_resp

        allowed_ids = payload.get("ids")
        if allowed_ids is None or int(deliverable_id) not in allowed_ids:
            return Response({"error": "This item is not included in the shared link."}, status=status.HTTP_403_FORBIDDEN)

        deliverable = order.deliverables.filter(id=deliverable_id).first()
        if not deliverable:
            return Response({"error": "Deliverable not found."}, status=status.HTTP_404_NOT_FOUND)

        inline = str(request.query_params.get('inline', '')).lower() in ('1', 'true', 'yes')
        return self._stream_deliverable_response(order, deliverable, inline=inline)

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny], url_path='public-preview')
    def public_preview(self, request, pk=None):
        order = Order.objects.filter(id=pk, is_deleted=False).first()
        if not order:
            return Response({"error": "Order preview not found."}, status=status.HTTP_404_NOT_FOUND)

        payload, err_resp = self._authorize_public_preview(request, order)
        if err_resp:
            return err_resp

        title = "Bespoke Jewellery 3D CAD"
        if getattr(order, 'is_file_edit', False) and getattr(order, 'file_edit_request', None):
            title = order.file_edit_request.original_file_name or f"CAD Modification #{order.id}"
        elif getattr(order, 'custom_request', None):
            cat = getattr(order.custom_request, 'category', None)
            title = (cat.name if cat else None) or f"Bespoke CAD Order #{order.id}"

        share_token = request.query_params.get('s', '').strip()
        items = []
        renders = []

        if share_token and payload.get("ids") is not None:
            selected_ids = payload.get("ids", [])
            for d in order.deliverables.filter(id__in=selected_ids).order_by('-uploaded_at'):
                fname = d.original_filename or (os.path.basename(d.file.name) if d.file else f"{d.file_type}_{d.id}")
                size_bytes = d.file_size_bytes or 0
                if size_bytes >= 1024 * 1024:
                    size_str = f"{size_bytes / (1024 * 1024):.1f} MB"
                elif size_bytes > 0:
                    size_str = f"{size_bytes / 1024:.1f} KB"
                else:
                    size_str = ""

                inline_url = f"/api/orders/{order.id}/public-preview/download/{d.id}/?s={share_token}&inline=1"
                dl_url = f"/api/orders/{order.id}/public-preview/download/{d.id}/?s={share_token}"
                if request:
                    inline_url = request.build_absolute_uri(inline_url)
                    dl_url = request.build_absolute_uri(dl_url)

                item_obj = {
                    "id": d.id,
                    "file_type": d.file_type,
                    "filename": fname,
                    "file_size": size_str,
                    "url": inline_url,
                    "download_url": dl_url,
                }
                items.append(item_obj)
                if d.file_type == "render":
                    renders.append({"id": d.id, "url": inline_url, "filename": fname})
        else:
            for d in order.deliverables.filter(file_type="render").order_by('-uploaded_at'):
                url = None
                if d.file:
                    url = request.build_absolute_uri(d.file.url) if request else d.file.url
                elif getattr(d, 'gdrive_view_link', None):
                    url = d.gdrive_view_link
                if url:
                    renders.append({
                        "id": d.id,
                        "url": url,
                        "filename": d.original_filename or (d.file.name.split('/')[-1] if d.file else f"Render_{d.id}.png"),
                    })

            if not renders and order.preview_image:
                url = request.build_absolute_uri(order.preview_image.url) if request else order.preview_image.url
                renders.append({"id": 0, "url": url, "filename": "Preview.png"})

        return Response({
            "order_id": order.id,
            "title": title,
            "status": order.status,
            "already_approved": order.milestones.filter(stage__icontains='Approved').exists(),
            "revisions_count": order.revision_requests.count(),
            "renders": renders,
            "items": items,
        })

    @action(detail=True, methods=['post'], permission_classes=[permissions.AllowAny], url_path='public-preview/approve')
    def public_preview_approve(self, request, pk=None):
        order = Order.objects.filter(id=pk, is_deleted=False).first()
        if not order:
            return Response({"error": "Order preview not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err_resp = self._authorize_public_preview(request, order)
        if err_resp:
            return err_resp
        self._perform_approve_design_preview(order)
        return Response({
            "message": "3D Design Preview Approved!",
            "status": order.status,
            "already_approved": True,
        })

    @action(detail=True, methods=['post'], permission_classes=[permissions.AllowAny], url_path='public-preview/request-revision')
    def public_preview_request_revision(self, request, pk=None):
        order = Order.objects.filter(id=pk, is_deleted=False).first()
        if not order:
            return Response({"error": "Order preview not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err_resp = self._authorize_public_preview(request, order)
        if err_resp:
            return err_resp
        comment = str(request.data.get('comment', '')).strip()
        if not comment:
            return Response({"error": "Please provide your comments or change instructions."}, status=status.HTTP_400_BAD_REQUEST)
        voice_note = request.FILES.get('voice_note')
        reference_image = request.FILES.get('reference_image')
        rev_req = self._perform_create_revision_request(
            order,
            comment=comment,
            voice_note=voice_note,
            reference_image=reference_image,
        )
        return Response({
            "message": "Revision request submitted successfully.",
            "revision_number": rev_req.revision_number,
            "status": order.status,
            "already_approved": False,
        }, status=status.HTTP_201_CREATED)

    def _sync_and_check_order_fully_paid(self, order):
        """Marks any $0.00 milestone stages as PAID and returns True if 100% of total_price is paid."""
        stages = order.payment_stages.all()
        if stages.exists():
            zero_unpaid = stages.filter(amount__lte=Decimal('0.00')).exclude(status=OrderPaymentStage.Status.PAID)
            if zero_unpaid.exists():
                zero_unpaid.update(status=OrderPaymentStage.Status.PAID, paid_at=timezone.now())
            unpaid_positive = stages.filter(amount__gt=Decimal('0.00')).exclude(status=OrderPaymentStage.Status.PAID)
            paid_amt = sum((s.amount for s in stages.filter(status=OrderPaymentStage.Status.PAID)), Decimal('0.00'))
            if not unpaid_positive.exists() and (paid_amt >= (order.total_price or Decimal('0.00')) or order.advance_paid):
                if not order.balance_paid:
                    order.balance_paid = True
                    order.save(update_fields=['balance_paid'])
                return True
            return bool(order.balance_paid)
        return bool(order.balance_paid)

    # STAGE 10 — ADMIN QUALITY APPROVAL
    @action(detail=True, methods=['post'], permission_classes=[IsAdminOrStaffManager], url_path='admin-review')
    def admin_review(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot review a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        decision = request.data.get('decision') or request.data.get('action')  # 'approve' or 'reject'
        notes = request.data.get('notes', '')

        if decision == 'approve':
            is_fully_paid = self._sync_and_check_order_fully_paid(order)
            if is_fully_paid:
                order.status = Order.Status.COMPLETED
                order.balance_paid = True
                order.handed_over_at = timezone.now()
            else:
                order.status = Order.Status.PREVIEW_READY

            order.quality_approved = True
            order.admin_review_notes = notes
            update_fields = ['status', 'balance_paid', 'quality_approved', 'admin_review_notes']
            if order.handed_over_at:
                update_fields.append('handed_over_at')
            order.save(update_fields=update_fields)

            if order.assigned_staff:
                try:
                    from apps.payments.services import credit_staff_for_approved_order
                    credit_staff_for_approved_order(order, actor=request.user)
                except Exception:
                    pass

            OrderMilestone.objects.create(order=order, stage=f"3D CAD Preview v{order.current_version} Approved by Admin QC")

            # Mark any open or in-progress revision requests as addressed
            order.revision_requests.filter(status__in=[RevisionRequest.Status.OPEN, RevisionRequest.Status.IN_PROGRESS]).update(
                status=RevisionRequest.Status.ADDRESSED,
                addressed_at=timezone.now(),
                addressed_by=request.user
            )

            # Unlock next stage when 3D CAD Preview passes QC (supports 2-stage and legacy 3-stage orders)
            stage1 = order.payment_stages.filter(trigger_type="on_design_approval", status=OrderPaymentStage.Status.LOCKED).first()
            if stage1:
                stage1.status = OrderPaymentStage.Status.DUE
                stage1.save(update_fields=['status'])
            else:
                final_stage = order.payment_stages.filter(trigger_type="on_final_delivery", status=OrderPaymentStage.Status.LOCKED).first()
                if final_stage and order.advance_paid:
                    final_stage.status = OrderPaymentStage.Status.DUE
                    final_stage.save(update_fields=['status'])

            create_notification(
                recipient=order.client,
                title=f"3D CAD Preview (v{order.current_version}) Ready!",
                body=f"Your 3D CAD design preview for Order #{order.id} (v{order.current_version}) has passed Admin QC and is ready for review!",
                notification_type="preview_ready",
                related_order=order
            )

            # Send email to client
            if order.client and order.client.email:
                try:
                    preview_subject = f"3D CAD Preview Ready (v{order.current_version}) — Order #{order.id} — Shiuli CAD Studio"
                    preview_paragraphs = [
                        f"Hello {order.client.first_name or order.client.username},",
                        f"Great news! Your 3D CAD jewellery model preview for <strong>Order #{order.id} (v{order.current_version})</strong> has passed Studio Quality Control review and is ready for your inspection.",
                        "Log into your atelier portal to inspect the interactive 360° views, examine stone settings, and approve or request adjustments."
                    ]
                    preview_html = build_luxury_email_html(
                        headline=f"3D CAD Preview Ready (v{order.current_version})",
                        paragraphs=preview_paragraphs,
                        action_button_text="INSPECT 3D CAD PREVIEW",
                        action_button_url="https://shiulicad.com/account",
                        footer_note="Inspect high-resolution 3D turnarounds directly in your client dashboard."
                    )
                    send_mail(
                        subject=preview_subject,
                        message="\n\n".join(preview_paragraphs) + "\n\nWarm regards,\nShiuli CAD Studio",
                        recipient_list=[order.client.email],
                        html_message=preview_html,
                        fail_silently=True
                    )
                except Exception as mail_err:
                    print(f"[Mail Warning] Could not send preview ready email: {mail_err}")

            return Response(AdminOrderSerializer(order, context={'request': request}).data)

        elif decision == 'reject':
            order.status = Order.Status.WITH_DESIGNER
            order.admin_review_notes = notes
            order.save(update_fields=['status', 'admin_review_notes'])

            OrderMilestone.objects.create(order=order, stage=f"Admin QC Revision: {notes[:100]}")

            if order.assigned_staff:
                create_notification(
                    recipient=order.assigned_staff,
                    title=f"Revision Requested: Order #{order.id}",
                    body=f"Admin requested revisions for Order #{order.id}: {notes}",
                    notification_type="revision_requested",
                    related_order=order
                )
            return Response(AdminOrderSerializer(order, context={'request': request}).data)

        return Response({"error": "Invalid decision. Use 'approve' or 'reject'."}, status=status.HTTP_400_BAD_REQUEST)

    # ADMIN CALL & CONSULTATION NOTES (SAVED PER PARTICULAR ORDER)
    @action(detail=True, methods=['post', 'patch'], permission_classes=[permissions.IsAuthenticated], url_path='update-notes')
    def update_notes(self, request, pk=None):
        order = self.get_object()
        notes = request.data.get('admin_call_notes', request.data.get('notes', ''))
        order.admin_call_notes = notes
        order.save(update_fields=['admin_call_notes'])

        # Sync back to linked CustomRequest if available
        if order.custom_request:
            try:
                order.custom_request.admin_call_notes = notes
                order.custom_request.save(update_fields=['admin_call_notes'])
            except Exception:
                pass

        return Response({
            "status": "success",
            "id": order.id,
            "admin_call_notes": order.admin_call_notes,
            "message": f"Admin notes saved for Order #{order.id}"
        })

    # STAGE 11 — CLIENT 3D DESIGN PREVIEW APPROVAL
    def _perform_approve_design_preview(self, order):
        from apps.payments.services import approve_design_preview_and_unlock_stage, credit_staff_for_approved_order
        approve_design_preview_and_unlock_stage(order)

        # If order passed QC and client has no open revisions, complete order and credit staff if fully paid
        has_open_revisions = order.revision_requests.filter(
            status__in=[RevisionRequest.Status.OPEN, RevisionRequest.Status.IN_PROGRESS]
        ).exists()
        is_fully_paid = self._sync_and_check_order_fully_paid(order)
        if order.quality_approved and not has_open_revisions and is_fully_paid:
            order.status = Order.Status.COMPLETED
            order.handed_over_at = timezone.now()
            order.save(update_fields=['status', 'handed_over_at'])
            if order.assigned_staff:
                try:
                    credit_staff_for_approved_order(order)
                except Exception:
                    pass

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated], url_path='approve-design-preview')
    def approve_design_preview(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)
        if order.client != request.user and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)

        self._perform_approve_design_preview(order)
        return Response(ClientOrderSerializer(order, context={'request': request}).data)

    # STAGE 11B — CLIENT IN-APP REVISION REQUESTS (GET & POST)
    @action(detail=True, methods=['get', 'post'], permission_classes=[permissions.IsAuthenticated], url_path='revision-requests')
    def revision_requests(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)

        if request.method == 'GET':
            if (
                order.client != request.user and
                getattr(request.user, 'role', None) not in ['admin', 'staff'] and
                not getattr(request.user, 'is_staff', False) and
                not getattr(request.user, 'is_superuser', False)
            ):
                return Response({"error": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)

            revisions = order.revision_requests.all().order_by('-created_at')
            return Response(RevisionRequestSerializer(revisions, many=True, context={'request': request}).data)

        # POST: Client requests design adjustments
        if order.client != request.user and getattr(request.user, 'role', None) != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. Only the ordering client may submit revision requests."}, status=status.HTTP_403_FORBIDDEN)

        comment = request.data.get('comment', '').strip()
        if not comment:
            return Response({"error": "Please provide your comments or change instructions."}, status=status.HTTP_400_BAD_REQUEST)

        voice_note = request.FILES.get('voice_note')
        reference_image = request.FILES.get('reference_image')

        rev_req = self._perform_create_revision_request(
            order,
            comment=comment,
            voice_note=voice_note,
            reference_image=reference_image,
        )
        return Response(RevisionRequestSerializer(rev_req, context={'request': request}).data, status=status.HTTP_201_CREATED)

    def _perform_create_revision_request(self, order, comment, voice_note=None, reference_image=None):
        from apps.staff_management.models import PlatformSettings
        try:
            platform_settings = PlatformSettings.load()
            free_allowed = platform_settings.free_revisions_allowed
            extra_fee = platform_settings.extra_revision_fee
        except Exception:
            free_allowed = 2
            extra_fee = Decimal('500.00')

        existing_revisions_count = order.revision_requests.count()
        revision_num = existing_revisions_count + 1
        is_paid = (existing_revisions_count < free_allowed)
        fee = Decimal('0.00') if is_paid else extra_fee

        rev_req = RevisionRequest.objects.create(
            order=order,
            deliverable_version=order.current_version,
            revision_number=revision_num,
            client=order.client,
            comment=comment,
            voice_note=voice_note,
            reference_image=reference_image,
            is_paid=is_paid,
            fee_charged=fee,
            status=RevisionRequest.Status.OPEN
        )

        # Advance order current_version for the next iteration of CAD deliverable uploads
        order.current_version += 1
        order.status = Order.Status.REVISION_REQUESTED
        order.quality_approved = False
        order.save(update_fields=['current_version', 'status', 'quality_approved'])

        OrderMilestone.objects.create(
            order=order,
            stage=f"Revision #{revision_num} Requested by Client: {comment[:50]}"
        )

        # 1. In-App Notification & Email to Assigned Staff
        if order.assigned_staff:
            create_notification(
                recipient=order.assigned_staff,
                title=f"Changes Requested: Order #{order.id} (Rev #{revision_num})",
                body=f"Client requested CAD changes for Order #{order.id}: \"{comment[:100]}\"",
                notification_type="revision_requested",
                related_order=order
            )
            if order.assigned_staff.email:
                try:
                    staff_subj = f"Design Revision #{revision_num} Requested — Order #{order.id} — Shiuli CAD Studio"
                    staff_paras = [
                        f"Hello {order.assigned_staff.first_name or order.assigned_staff.username},",
                        f"The client has requested design adjustments on <strong>Order #{order.id}</strong> (previous deliverable v{rev_req.deliverable_version}).",
                        f"<strong>Client Revision Notes:</strong><br/><em style='color:#F5E7A3;'>\"{comment}\"</em>",
                        f"Please access your staff workbench, update the CAD geometry, and upload deliverable v{order.current_version} for QC approval."
                    ]
                    staff_html = build_luxury_email_html(
                        headline=f"Design Revision #{revision_num} Requested",
                        paragraphs=staff_paras,
                        action_button_text="OPEN STAFF WORKBENCH",
                        action_button_url="https://shiulicad.com/staff-portal",
                        footer_note="Deliverable turnaround expected within active order milestone window."
                    )
                    send_mail(
                        subject=staff_subj,
                        message="\n\n".join(staff_paras) + "\n\nShiuli Atelier Production Desk",
                        recipient_list=[order.assigned_staff.email],
                        html_message=staff_html,
                        fail_silently=True
                    )
                except Exception as mail_err:
                    print(f"[Mail Warning] {mail_err}")

        # 2. In-App Notification & Email to Studio Admin
        for admin_user in User.objects.filter(role=User.Role.ADMIN):
            create_notification(
                recipient=admin_user,
                title=f"Client Requested Changes: Order #{order.id}",
                body=f"Order #{order.id} revision #{revision_num} requested by {order.client.username if order.client else (order.custom_request.contact_name if order.custom_request else 'Client')}.",
                notification_type="revision_requested",
                related_order=order
            )

        # 3. Confirmation Email to Client
        if order.client and order.client.email:
            try:
                client_subj = f"Revision Request Received — Order #{order.id} — Shiuli CAD Studio"
                client_paras = [
                    f"Hello {order.client.first_name or order.client.username},",
                    f"We have received your revision request for <strong>Order #{order.id} (Revision #{revision_num})</strong>.",
                    f"<strong>Your Submitted Notes:</strong><br/><em style='color:#F5E7A3;'>\"{comment}\"</em>",
                    "Our CAD engineering atelier is updating your jewelry geometry. Once the new 3D turnaround preview is rendered and passes QC review, you will be notified to inspect it in your dashboard."
                ]
                client_html = build_luxury_email_html(
                    headline="Revision Request Confirmed",
                    paragraphs=client_paras,
                    action_button_text="VIEW ORDER STATUS",
                    action_button_url="https://shiulicad.com/account",
                    footer_note="Thank you for partnering with Shiuli CAD Studio Atelier."
                )
                send_mail(
                    subject=client_subj,
                    message="\n\n".join(client_paras) + "\n\nWarm regards,\nShiuli CAD Studio",
                    recipient_list=[order.client.email],
                    html_message=client_html,
                    fail_silently=True
                )
            except Exception as mail_err:
                print(f"[Mail Warning] {mail_err}")

        return rev_req

    # ADMIN TOGGLE DOWNLOAD PERMISSION
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='toggle-download-permission')
    def toggle_download_permission(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot toggle download permission for a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        enabled = request.data.get('enabled')
        target_state = bool(enabled) if enabled is not None else not order.download_enabled_by_admin

        # Require 100% full payment before enabling download
        if target_state:
            is_fully_paid = self._sync_and_check_order_fully_paid(order)
            if not is_fully_paid and order.status != Order.Status.COMPLETED:
                stages = order.payment_stages.all()
                if stages.exists():
                    paid_amt = sum(s.amount for s in stages.filter(status='paid'))
                    return Response({
                        "error": f"Cannot enable CAD download: Client has only paid ${paid_amt:,.2f} of ${order.total_price:,.2f} across milestone stages. 100% full payment is required before unlocking CAD download."
                    }, status=status.HTTP_400_BAD_REQUEST)
                return Response({
                    "error": "Cannot enable CAD download: 100% full payment is required before unlocking CAD download."
                }, status=status.HTTP_400_BAD_REQUEST)

        order.download_enabled_by_admin = target_state
        order.save(update_fields=['download_enabled_by_admin'])

        create_notification(
            recipient=order.client,
            title="CAD Download Enabled!" if order.download_enabled_by_admin else "CAD Download Locked",
            body=f"Admin has {'enabled' if order.download_enabled_by_admin else 'disabled'} CAD file downloads for Order #{order.id}.",
            notification_type="general",
            related_order=order
        )

        return Response(AdminOrderSerializer(order, context={'request': request}).data)

    # ADMIN ASSIGN / REASSIGN MODELLER OR RELEASE TO OPEN POOL
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='reassign')
    def reassign_staff(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot reassign a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        staff_id = request.data.get('staff_id')

        if not staff_id or str(staff_id).strip() in ['', 'null', '0', 'unassigned']:
            # Release back to open pool
            old_staff = order.assigned_staff
            order.assigned_staff = None
            order.status = Order.Status.IN_DESIGN
            order.unassigned_since = timezone.now()
            order.save(update_fields=['assigned_staff', 'status', 'unassigned_since'])

            OrderMilestone.objects.create(
                order=order,
                stage=f"Released to Open Pool by Admin (Previously assigned to: {old_staff.username if old_staff else 'Unassigned'})"
            )
            return Response(AdminOrderSerializer(order, context={'request': request}).data)

        from apps.accounts.models import User
        # Resolve staff by id or username
        staff_user = None
        if str(staff_id).isdigit():
            staff_user = User.objects.filter(id=int(staff_id), role__in=[User.Role.STAFF, User.Role.STAFF_MANAGER]).first()
        if not staff_user:
            staff_user = User.objects.filter(username=str(staff_id), role__in=[User.Role.STAFF, User.Role.STAFF_MANAGER]).first()

        if not staff_user:
            return Response({"error": f"CAD Modeller or Staff Manager with ID or username '{staff_id}' not found."}, status=status.HTTP_404_NOT_FOUND)

        # Capacity check (freelance staff only; salaried staff managers have no pool cap)
        profile = getattr(staff_user, 'staff_profile', None)
        max_jobs = profile.max_concurrent_jobs if profile else 2
        active_jobs = Order.objects.filter(assigned_staff=staff_user, status=Order.Status.WITH_DESIGNER).exclude(id=order.id).count()

        force = request.data.get('force', False)
        if staff_user.role == User.Role.STAFF and active_jobs >= max_jobs and not force:
            return Response({
                "error": f"{staff_user.get_full_name() or staff_user.username} is at maximum capacity ({active_jobs}/{max_jobs} active jobs).",
                "capacity_full": True,
                "current_load": active_jobs,
                "max_limit": max_jobs
            }, status=status.HTTP_400_BAD_REQUEST)

        order.assigned_staff = staff_user
        order.status = Order.Status.WITH_DESIGNER
        order.assigned_at = timezone.now()
        update_fields = ['assigned_staff', 'status', 'assigned_at']
        if staff_user.role == User.Role.STAFF_MANAGER:
            order.admin_commission_percentage = Decimal('100.00')
            order.staff_payout_price = Decimal('0.00')
            update_fields.extend(['admin_commission_percentage', 'staff_payout_price'])
        order.save(update_fields=update_fields)

        OrderMilestone.objects.create(
            order=order,
            stage=f"Assigned to CAD Modeller: {staff_user.get_full_name() or staff_user.username}"
        )

        create_notification(
            recipient=staff_user,
            title=f"New CAD Assignment: Order #{order.id}",
            body=f"Studio Admin has assigned custom CAD Order #{order.id} to your workbench.",
            notification_type="general",
            related_order=order
        )

        return Response(AdminOrderSerializer(order, context={'request': request}).data)

    # ADMIN SET / UPDATE COMMISSION ON PARTICULAR ORDER
    @action(detail=True, methods=['post', 'patch'], permission_classes=[IsAdmin], url_path='set-commission')
    def set_commission(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot set commission on a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        commission_pct = request.data.get('admin_commission_percentage')
        if commission_pct is not None:
            try:
                from decimal import Decimal
                order.admin_commission_percentage = Decimal(str(commission_pct))
                order.staff_payout_price = order.calculate_staff_payout()
                order.save(update_fields=['admin_commission_percentage', 'staff_payout_price'])
            except Exception as e:
                return Response({"error": f"Invalid commission rate: {e}"}, status=status.HTTP_400_BAD_REQUEST)
        return Response(AdminOrderSerializer(order, context={'request': request}).data)

    # ADMIN APPROVE ORDER & RELEASE TO STAFF POOL WITH COMMISSION
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='approve-to-pool')
    def approve_to_pool(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot release a deleted order to pool."}, status=status.HTTP_404_NOT_FOUND)
        commission_pct = request.data.get('admin_commission_percentage')
        if commission_pct is not None:
            try:
                from decimal import Decimal
                order.admin_commission_percentage = Decimal(str(commission_pct))
                order.staff_payout_price = order.calculate_staff_payout()
            except Exception:
                pass

        order.status = Order.Status.IN_DESIGN
        order.assigned_staff = None
        order.unassigned_since = timezone.now()
        order.save()

        release_order_to_pool(order)
        return Response({
            "message": f"Order #{order.id} approved and released to Staff Job Pool with {order.admin_commission_percentage}% admin commission.",
            "order": AdminOrderSerializer(order, context={'request': request}).data
        })

    # STAGE 12 — GENERATE 6-DIGIT OTP FOR CAD DOWNLOAD UPON 100% PAYMENT + ADMIN TOGGLE
    @action(detail=True, methods=['post'], permission_classes=[IsClient], url_path='request-otp')
    def request_order_otp(self, request, pk=None):
        from apps.payments.models import DownloadOTP
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)

        # Check if 100% of payment stages are paid
        unpaid_stages = order.payment_stages.exclude(status='paid')
        if unpaid_stages.exists():
            return Response({
                "error": "All payment stages must be fully paid before generating secure CAD download OTP."
            }, status=status.HTTP_400_BAD_REQUEST)

        # Check if Admin has toggled download permission ON
        if not order.download_enabled_by_admin:
            return Response({
                "error": "Download permission is currently locked by studio administration. Please contact atelier support to enable your download."
            }, status=status.HTTP_403_FORBIDDEN)

        # Check if staff has uploaded production CAD deliverables
        has_cad = order.deliverables.filter(file_type__in=['3dm', 'stl', 'zip']).exists()
        if not has_cad:
            return Response({
                "error": "The assigned CAD designer has not uploaded the production CAD files (.3DM / .STL / .ZIP) for this order yet. Download will become available once staff uploads them."
            }, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        otp_code = generate_6digit_otp()
        otp_hash = make_password(otp_code)
        expires_at = now + timedelta(minutes=10)

        DownloadOTP.objects.filter(order=order, is_verified=False).delete()
        DownloadOTP.objects.create(
            order=order,
            otp_hash=otp_hash,
            expires_at=expires_at,
            attempts=0,
            is_verified=False
        )

        # Print OTP in terminal for dev verification
        print("\n" + "=" * 70, flush=True)
        print(f"[OTP DEBUG LOG] CUSTOM ORDER CAD DOWNLOAD", flush=True)
        print(f"   Order ID:    #{order.id}", flush=True)
        print(f"   Buyer Email: {request.user.email}", flush=True)
        print(f"   VERIFICATION CODE (OTP): >>> {otp_code} <<<", flush=True)
        print("=" * 70 + "\n", flush=True)

        try:
            send_otp_email(
                email=request.user.email,
                otp_code=otp_code,
                name=request.user.first_name or request.user.username,
                purpose="download_otp"
            )
            print(f"[EMAIL SUCCESS] Dispatched OTP code {otp_code} to {request.user.email} via Gmail SMTP.", flush=True)
        except Exception as e:
            print(f"[EMAIL ERROR] Google SMTP failed to deliver OTP email to {request.user.email}: {e}", flush=True)

        resp_data = {
            "message": f"Verification code sent to {request.user.email}.",
            "expires_in_seconds": 600,
            "masked_email": request.user.email[:2] + "***" + request.user.email[request.user.email.find('@'):] if '@' in request.user.email else request.user.email
        }
        return Response(resp_data)

    # STAGE 12 — VERIFY 6-DIGIT OTP AND GENERATE SECURE SINGLE-USE DOWNLOAD TOKEN
    @action(detail=True, methods=['post'], permission_classes=[IsClient], url_path='verify-otp')
    def verify_order_otp(self, request, pk=None):
        from apps.payments.models import DownloadOTP, DownloadToken
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Order has been deleted."}, status=status.HTTP_404_NOT_FOUND)
        code = str(request.data.get('code', '')).strip()

        if not code:
            return Response({"error": "Verification code is required."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        otp_obj = DownloadOTP.objects.filter(order=order, is_verified=False).order_by('-created_at').first()

        if not otp_obj or otp_obj.expires_at < now:
            return Response({"error": "Verification code has expired or is invalid. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.attempts >= 5:
            return Response({"error": "Too many failed attempts. Code locked out. Please request a new code."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        if not check_password(code, otp_obj.otp_hash):
            otp_obj.attempts += 1
            otp_obj.save(update_fields=['attempts'])
            remaining = 5 - otp_obj.attempts
            return Response({"error": f"Invalid code. {remaining} attempt(s) remaining."}, status=status.HTTP_400_BAD_REQUEST)

        otp_obj.is_verified = True
        otp_obj.save(update_fields=['is_verified'])

        # USER REQUIREMENT:
        # Immediately turn off admin download toggle so button disappears from customer portal
        order.download_enabled_by_admin = False
        order.download_count += 1
        order.save(update_fields=['download_enabled_by_admin', 'download_count'])

        # Generate single-use DownloadToken
        raw_token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(hours=48)

        DownloadToken.objects.create(
            order=order,
            token=raw_token,
            locked_email=request.user.email,
            expires_at=expires_at,
            is_used=False
        )

        from apps.payments.views_purchases import get_frontend_base_url
        base_url = get_frontend_base_url(request)
        download_url = f"{base_url}/download/{raw_token}"

        print("\n" + "=" * 70, flush=True)
        print(f"[SECURE DOWNLOAD LINK LOG] CUSTOM ORDER", flush=True)
        print(f"   Order ID:    #{order.id}", flush=True)
        print(f"   Buyer Email: {request.user.email}", flush=True)
        print(f"   DOWNLOAD LINK: >>> {download_url} <<<", flush=True)
        print("=" * 70 + "\n", flush=True)

        try:
            download_subj = f"Your 3D CAD Download Link — Order #{order.id} — Shiuli CAD Studio"
            download_paras = [
                f"Hello {request.user.first_name or request.user.username},",
                f"Your email verification is confirmed! Your bespoke jewelry production files (.3DM / .STL / 4K Renders) for <strong>Order #{order.id}</strong> are ready for download.",
                "Click the button below to download your complete production package:",
                "<strong>IMPORTANT SECURITY NOTICE:</strong><br/>- This link can be used to download your production files (.3DM / .STL) <strong>ONCE only</strong>.<br/>- After downloading, this link automatically self-destructs and cannot be opened again."
            ]
            download_html = build_luxury_email_html(
                headline="Your Custom CAD Files are Ready",
                paragraphs=download_paras,
                action_button_text="DOWNLOAD PRODUCTION CAD FILES",
                action_button_url=download_url,
                footer_note="Single-use link valid for 48 hours. If you did not initiate this request, contact support immediately."
            )
            send_mail(
                subject=download_subj,
                message="\n\n".join(download_paras) + f"\n\nDownload Link: {download_url}\n\nWarm regards,\nShiuli CAD Studio",
                recipient_list=[request.user.email],
                html_message=download_html,
                fail_silently=False
            )
            print(f"[EMAIL SUCCESS] Dispatched single-use download link to {request.user.email} via Gmail SMTP.", flush=True)
        except Exception as e:
            print(f"[EMAIL ERROR] Google SMTP failed to deliver download link email to {request.user.email}: {e}", flush=True)

        return Response({
            "message": f"Verification confirmed! Single-use download link sent to {request.user.email}. Note: the link will expire immediately after first download.",
            "download_token": raw_token,
            "download_url": download_url
        })

    # ADMIN PLACE / CREATE ORDER FOR CUSTOMER
    @action(detail=False, methods=['post'], permission_classes=[IsAdmin], url_path='admin-create')
    def admin_create(self, request):
        from apps.catalog.models import Category
        from apps.payments.models import Payment

        data = request.data
        client_id = data.get('client_id')
        client_name = str(data.get('client_name', '')).strip()
        client_email = str(data.get('client_email', '')).strip()
        client_phone = str(data.get('client_phone', '')).strip()

        # 1. Resolve existing customer user ONLY when explicitly selected;
        #    for admin-managed new customers, do NOT create a User account.
        client = None
        if client_id and str(client_id).isdigit():
            client = User.objects.filter(id=int(client_id)).first()

        if not client and not client_email and not client_name:
            return Response(
                {"error": "Customer name/email or existing customer selection is required to place an order."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # 2. Extract jewelry specifications
        title = data.get('title') or data.get('item_name') or 'Custom Bespoke Jewellery CAD'
        category_id = data.get('category_id') or data.get('category')
        category = Category.objects.filter(id=int(category_id)).first() if category_id and str(category_id).isdigit() else None
        if not category and category_id:
            cat_str = str(category_id).strip()
            category = (
                Category.objects.filter(name__iexact=cat_str).first() or
                Category.objects.filter(slug__iexact=cat_str).first() or
                Category.objects.filter(slug__iexact=cat_str.replace(' ', '-').replace('&', 'and')).first()
            )
            if not category:
                for c in Category.objects.all():
                    if c.name.lower() in cat_str.lower() or cat_str.lower() in c.name.lower():
                        category = c
                        break

        metal_alloy_id = data.get('metal_alloy_id') or data.get('metal_alloy')
        metal_alloy = MetalAlloy.objects.filter(id=int(metal_alloy_id)).first() if metal_alloy_id and str(metal_alloy_id).isdigit() else None
        if not metal_alloy and metal_alloy_id:
            ma_str = str(metal_alloy_id).strip()
            metal_alloy = MetalAlloy.objects.filter(name__iexact=ma_str).first()
            if not metal_alloy:
                for m in MetalAlloy.objects.all():
                    if m.name.lower() in ma_str.lower() or ma_str.lower() in m.name.lower():
                        metal_alloy = m
                        break
            if not metal_alloy:
                swatch = '#E5E7EB' if any(x in ma_str.lower() for x in ['platinum', 'white', 'silver']) else '#F3C544'
                metal_alloy, _ = MetalAlloy.objects.get_or_create(name=ma_str, defaults={'swatch_color': swatch})

        ring_size = data.get('ring_size', '')
        ring_size_standard = data.get('ring_size_standard', 'US')
        raw_weight = data.get('target_weight_grams')
        target_weight_grams = (
            raw_weight
            if raw_weight is not None and str(raw_weight).strip().lower() not in ('', 'null', 'none')
            else None
        )
        description = data.get('description', '') or data.get('design_brief', '')
        special_instructions = data.get('special_instructions', '') or title
        raw_needed_by = data.get('needed_by_date')
        needed_by_date = (
            raw_needed_by
            if raw_needed_by is not None and str(raw_needed_by).strip().lower() not in ('', 'null', 'none')
            else None
        )
        admin_call_notes = data.get('admin_call_notes', '')

        # Telegram, Address & Company extra details
        client_telegram = str(data.get('client_telegram') or data.get('telegram_handle') or '').strip()
        client_address = str(data.get('client_address') or data.get('address') or '').strip()
        company_name = str(data.get('company_name') or '').strip()

        extra_info_lines = []
        if company_name: extra_info_lines.append(f"🏢 Company/Brand: {company_name}")
        if client_telegram: extra_info_lines.append(f"✈️ Telegram: {client_telegram}")
        if client_address: extra_info_lines.append(f"📍 Address: {client_address}")

        if extra_info_lines:
            header = "\n".join(extra_info_lines)
            admin_call_notes = f"{header}\n\n{admin_call_notes}".strip()

        # 3. Commercials
        try:
            total_price = Decimal(str(data.get('total_price', '250.00')))
        except Exception:
            total_price = Decimal('250.00')

        # 4. Assigned staff check (resolve before finalizing commission/payout)
        assigned_staff_id = data.get('assigned_staff_id')
        assigned_staff = None
        if assigned_staff_id and str(assigned_staff_id).isdigit() and int(assigned_staff_id) > 0:
            assigned_staff = User.objects.filter(id=int(assigned_staff_id), role__in=[User.Role.STAFF, User.Role.STAFF_MANAGER]).first()

        if assigned_staff and assigned_staff.role == User.Role.STAFF_MANAGER:
            commission_pct = Decimal('100.00')
            staff_payout_price = Decimal('0.00')
        else:
            commission_pct = Decimal(str(data.get('admin_commission_percentage', '20.00')))
            multiplier = max(Decimal('0.00'), (Decimal('100.00') - commission_pct) / Decimal('100.00'))
            staff_payout_price = round(total_price * multiplier, 2)

        advance_amount = Decimal(str(data.get('advance_amount', round(total_price * Decimal('0.10'), 2))))
        raw_adv_paid = data.get('advance_paid', True)
        if isinstance(raw_adv_paid, str):
            advance_paid = raw_adv_paid.strip().lower() in ('true', '1', 'yes', 'on')
        else:
            advance_paid = bool(raw_adv_paid)
        deadline_hours = int(data.get('deadline_hours', 72))
        due_at = timezone.now() + timedelta(hours=deadline_hours)

        order_status = Order.Status.WITH_DESIGNER if assigned_staff else Order.Status.IN_DESIGN

        # 5. Link existing CustomRequest OR create new one
        custom_request_id = data.get('custom_request_id')
        custom_req = None
        if custom_request_id and str(custom_request_id).isdigit():
            custom_req = CustomRequest.objects.filter(id=int(custom_request_id)).first()
            if custom_req:
                custom_req.status = CustomRequest.Status.AGREED
                custom_req.agreed_price = total_price
                if category:
                    custom_req.category = category
                if metal_alloy:
                    custom_req.metal_alloy = metal_alloy
                if ring_size:
                    custom_req.ring_size = ring_size
                if ring_size_standard:
                    custom_req.ring_size_standard = ring_size_standard
                if target_weight_grams:
                    custom_req.target_weight_grams = Decimal(str(target_weight_grams))
                if needed_by_date:
                    custom_req.needed_by_date = needed_by_date
                if admin_call_notes:
                    if custom_req.admin_call_notes and admin_call_notes not in custom_req.admin_call_notes:
                        custom_req.admin_call_notes = f"{custom_req.admin_call_notes}\n\n{admin_call_notes}".strip()
                    else:
                        custom_req.admin_call_notes = admin_call_notes
                custom_req.save()

        if not custom_req:
            custom_req = CustomRequest.objects.create(
                client=client,
                request_mode='direct',
                status=CustomRequest.Status.AGREED,
                category=category,
                metal_alloy=metal_alloy,
                ring_size=ring_size,
                ring_size_standard=ring_size_standard,
                target_weight_grams=Decimal(str(target_weight_grams)) if target_weight_grams else None,
                description=description,
                special_instructions=special_instructions,
                needed_by_date=needed_by_date if needed_by_date else None,
                agreed_price=total_price,
                contact_name=client_name or (client.get_full_name() or client.username if client else ''),
                contact_email=client_email or (client.email if client else ''),
                contact_phone=client_phone or (client.phone_number if client else ''),
                admin_call_notes=admin_call_notes
            )

        # Save any reference photos uploaded by admin so assigned staff can view them
        uploaded_images = []
        if hasattr(request, 'FILES'):
            for key in ('reference_images', 'images', 'sketches'):
                for f in request.FILES.getlist(key):
                    if f not in uploaded_images:
                        uploaded_images.append(f)
            single_ref = request.FILES.get('reference_image')
            if single_ref and single_ref not in uploaded_images:
                uploaded_images.insert(0, single_ref)

        if uploaded_images:
            if not custom_req.reference_image:
                custom_req.reference_image = uploaded_images[0]
                custom_req.save(update_fields=['reference_image'])
            for img in uploaded_images:
                CustomRequestImage.objects.create(
                    request=custom_req,
                    image=img,
                    is_draft=False,
                )

        # Save voice note / audio recording if provided by admin
        uploaded_voice = None
        if hasattr(request, 'FILES'):
            uploaded_voice = request.FILES.get('voice_note') or request.FILES.get('voice_recording')
        if uploaded_voice and custom_req:
            custom_req.voice_note = uploaded_voice
            custom_req.save(update_fields=['voice_note'])

        # 6. Create or update Order linked to custom_req
        existing_order = Order.objects.filter(custom_request=custom_req).first() if custom_req else None
        if existing_order:
            order = existing_order
            order.assigned_staff = assigned_staff
            order.total_price = total_price
            order.currency = "USD"
            order.original_price_usd = total_price
            order.exchange_rate = Decimal(str(get_usd_to_inr_rate()))
            order.admin_commission_percentage = commission_pct
            order.staff_payout_price = staff_payout_price
            order.advance_amount = advance_amount
            order.advance_paid = advance_paid
            order.deadline_hours = deadline_hours
            order.due_at = due_at
            order.status = order_status
            if admin_call_notes:
                order.admin_call_notes = admin_call_notes
            if assigned_staff and not order.assigned_at:
                order.assigned_at = timezone.now()
            order.save()
        else:
            order = Order.objects.create(
                client=client,
                order_type=Order.OrderType.CUSTOM,
                custom_request=custom_req,
                assigned_staff=assigned_staff,
                total_price=total_price,
                currency="USD",
                original_price_usd=total_price,
                exchange_rate=Decimal(str(get_usd_to_inr_rate())),
                admin_commission_percentage=commission_pct,
                staff_payout_price=staff_payout_price,
                advance_amount=advance_amount,
                advance_paid=advance_paid,
                deadline_hours=deadline_hours,
                due_at=due_at,
                status=order_status,
                admin_call_notes=admin_call_notes,
                assigned_at=timezone.now() if assigned_staff else None,
                unassigned_since=None if assigned_staff else timezone.now()
            )

        # 7. Payment Stages
        if existing_order:
            order.payment_stages.all().delete()
        stage0_status = OrderPaymentStage.Status.PAID if advance_paid else OrderPaymentStage.Status.DUE
        adv_pct_val = round((advance_amount / total_price) * 100, 2) if total_price > 0 else Decimal('10.00')
        OrderPaymentStage.objects.create(
            order=order,
            label="Booking Confirmation Deposit",
            percentage=adv_pct_val,
            amount=advance_amount,
            order_index=0,
            trigger_type="immediate",
            status=stage0_status,
            paid_at=timezone.now() if advance_paid else None
        )
        rem_final = max(Decimal('0.00'), total_price - advance_amount)
        final_pct_val = round((rem_final / total_price) * 100, 2) if total_price > 0 else Decimal('90.00')
        is_full_upfront = advance_paid and rem_final <= Decimal('0.00')
        OrderPaymentStage.objects.create(
            order=order,
            label="Final CAD Delivery",
            percentage=final_pct_val,
            amount=rem_final,
            order_index=1,
            trigger_type="on_final_delivery",
            status=OrderPaymentStage.Status.PAID if is_full_upfront else OrderPaymentStage.Status.LOCKED,
            paid_at=timezone.now() if is_full_upfront else None,
        )
        if is_full_upfront and not order.balance_paid:
            order.balance_paid = True
            order.save(update_fields=['balance_paid'])

        if advance_paid:
            Payment.objects.create(
                order=order,
                payment_type=Payment.PaymentType.ADVANCE,
                amount=advance_amount,
                gateway_transaction_id="ADMIN_BOOKING_RECORD",
                payment_method="admin_manual",
                status=Payment.Status.SUCCESS,
                admin_verified_at=timezone.now(),
                admin_verified_by=request.user
            )

        # 8. Initial milestone
        customer_label = (client.get_full_name() or client.username) if client else (client_name or client_email or "Admin-Managed Customer")
        OrderMilestone.objects.create(
            order=order,
            stage=f"Order Placed by Studio Admin for Customer {customer_label}"
        )
        if assigned_staff:
            OrderMilestone.objects.create(
                order=order,
                stage=f"Assigned to Modeller: {assigned_staff.get_full_name() or assigned_staff.username}"
            )
            create_notification(
                recipient=assigned_staff,
                title=f"New CAD Order Assigned: #{order.id}",
                body=f"Admin created and assigned Order #{order.id} ({title}) to your workbench.",
                notification_type="general",
                related_order=order
            )

        return Response(AdminOrderSerializer(order, context={'request': request}).data, status=status.HTTP_201_CREATED)

    # ADMIN EDIT ALL ORDER DETAILS
    @action(detail=True, methods=['patch', 'put', 'post'], permission_classes=[IsAdminOrStaffManager], url_path='admin-update')
    def admin_update(self, request, pk=None):
        if is_staff_manager_user(request.user):
            return self._perform_staff_manager_deadline_update(request, pk)
        return self._perform_admin_order_update(request, pk)

    def _perform_staff_manager_deadline_update(self, request, order_id):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot edit a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        data = request.data
        allowed_keys = {'due_at', 'deadline_hours'}
        extra_keys = set(data.keys()) - allowed_keys if hasattr(data, 'keys') else set()
        if extra_keys:
            return Response(
                {"error": "Staff Managers can only update order deadlines (due_at / deadline_hours)."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if 'due_at' in data and data['due_at']:
            from django.utils.dateparse import parse_datetime, parse_date
            from datetime import datetime, time
            raw_due = data['due_at']
            parsed = parse_datetime(str(raw_due))
            if not parsed:
                p_date = parse_date(str(raw_due))
                if p_date:
                    parsed = datetime.combine(p_date, time(23, 59, 59))
            if not parsed:
                return Response({"error": "Invalid due_at format."}, status=status.HTTP_400_BAD_REQUEST)
            if timezone.is_naive(parsed):
                parsed = timezone.make_aware(parsed)
            order.due_at = parsed
            order.deadline_hours = max(1, int((order.due_at - timezone.now()).total_seconds() / 3600))
            order.save(update_fields=['due_at', 'deadline_hours'])
        elif 'deadline_hours' in data and data['deadline_hours'] is not None:
            order.deadline_hours = max(1, int(data['deadline_hours']))
            order.due_at = timezone.now() + timedelta(hours=order.deadline_hours)
            order.save(update_fields=['due_at', 'deadline_hours'])
        else:
            return Response({"error": "due_at or deadline_hours is required."}, status=status.HTTP_400_BAD_REQUEST)
        return Response(AdminOrderSerializer(order, context={'request': request}).data)

    def update(self, request, *args, **kwargs):
        if getattr(request.user, 'role', '') == 'admin' or getattr(request.user, 'is_superuser', False):
            return self._perform_admin_order_update(request, kwargs.get('pk'))
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        if getattr(request.user, 'role', '') == 'admin' or getattr(request.user, 'is_superuser', False):
            return self._perform_admin_order_update(request, kwargs.get('pk'))
        return super().partial_update(request, *args, **kwargs)

    def _perform_admin_order_update(self, request, order_id):
        from apps.catalog.models import Category

        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot edit a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        data = request.data
        req = order.custom_request

        # 1. Update Title & Descriptions
        title = data.get('title') or data.get('item_name')
        if req and title:
            req.special_instructions = title

        description = data.get('description') or data.get('design_brief')
        if req and description is not None:
            req.description = description

        # 2. Update Category & Specs
        category_id = data.get('category_id') or data.get('category')
        if req and category_id:
            if str(category_id).isdigit():
                req.category = Category.objects.filter(id=int(category_id)).first() or req.category
            else:
                req.category = Category.objects.filter(name__iexact=str(category_id)).first() or req.category

        metal_alloy_id = data.get('metal_alloy_id') or data.get('metal_alloy')
        if req and metal_alloy_id:
            if str(metal_alloy_id).isdigit():
                req.metal_alloy = MetalAlloy.objects.filter(id=int(metal_alloy_id)).first() or req.metal_alloy
            else:
                req.metal_alloy = MetalAlloy.objects.filter(name__iexact=str(metal_alloy_id)).first() or req.metal_alloy

        if req and 'ring_size' in data:
            req.ring_size = data.get('ring_size', '')
        if req and 'ring_size_standard' in data:
            req.ring_size_standard = data.get('ring_size_standard', 'US')
        if req and 'target_weight_grams' in data:
            val = data.get('target_weight_grams')
            req.target_weight_grams = Decimal(str(val)) if val else None
        if req and 'needed_by_date' in data:
            req.needed_by_date = data.get('needed_by_date') or None
            if req.needed_by_date:
                try:
                    from datetime import datetime, time
                    from django.utils.dateparse import parse_date
                    nb_val = req.needed_by_date
                    if isinstance(nb_val, str):
                        nb_val = parse_date(nb_val)
                    if nb_val:
                        order.due_at = timezone.make_aware(datetime.combine(nb_val, time(23, 59, 59)))
                        order.deadline_hours = max(1, int((order.due_at - timezone.now()).total_seconds() / 3600))
                except Exception:
                    pass

        # 3. Customer Info Updates
        client_name = data.get('client_name')
        client_email = data.get('client_email')
        client_phone = data.get('client_phone')
        if req:
            if client_name: req.contact_name = client_name
            if client_email: req.contact_email = client_email
            if client_phone: req.contact_phone = client_phone
        if order.client:
            if client_phone:
                order.client.phone_number = client_phone
            if client_name:
                parts = client_name.split(' ', 1)
                order.client.first_name = parts[0]
                if len(parts) > 1:
                    order.client.last_name = parts[1]
            order.client.save()

        # 4. Pricing & Commission
        if 'total_price' in data and data['total_price'] is not None:
            try:
                order.total_price = Decimal(str(data['total_price']))
                if req:
                    req.agreed_price = order.total_price
            except Exception:
                pass

        if 'admin_commission_percentage' in data and data['admin_commission_percentage'] is not None:
            try:
                order.admin_commission_percentage = Decimal(str(data['admin_commission_percentage']))
            except Exception:
                pass

        order.staff_payout_price = order.calculate_staff_payout()

        if 'advance_amount' in data and data['advance_amount'] is not None:
            try:
                order.advance_amount = Decimal(str(data['advance_amount']))
            except Exception:
                pass

        if 'advance_paid' in data:
            raw_ap = data['advance_paid']
            if isinstance(raw_ap, str):
                order.advance_paid = raw_ap.strip().lower() in ('true', '1', 'yes', 'on')
            else:
                order.advance_paid = bool(raw_ap)
            if order.advance_paid:
                from apps.payments.models import OrderPaymentStage
                order.payment_stages.filter(order_index=0, status=OrderPaymentStage.Status.DUE).update(
                    status=OrderPaymentStage.Status.PAID,
                    paid_at=timezone.now()
                )

        # 5. Deadlines & Schedule
        if 'due_at' in data and data['due_at']:
            try:
                from django.utils.dateparse import parse_datetime, parse_date
                from datetime import datetime, time
                raw_due = data['due_at']
                parsed = parse_datetime(str(raw_due))
                if not parsed:
                    p_date = parse_date(str(raw_due))
                    if p_date:
                        parsed = datetime.combine(p_date, time(23, 59, 59))
                if parsed:
                    if timezone.is_naive(parsed):
                        parsed = timezone.make_aware(parsed)
                    order.due_at = parsed
                    order.deadline_hours = max(1, int((order.due_at - timezone.now()).total_seconds() / 3600))
            except Exception:
                pass
        elif 'deadline_hours' in data and data['deadline_hours'] is not None:
            try:
                order.deadline_hours = int(data['deadline_hours'])
                order.due_at = timezone.now() + timedelta(hours=order.deadline_hours)
            except Exception:
                pass

        # 6. Status
        old_status = order.status
        if 'status' in data and data['status']:
            order.status = data['status']
            if old_status != order.status:
                OrderMilestone.objects.create(
                    order=order,
                    stage=f"Status updated to '{order.status.replace('_', ' ').title()}' by Studio Admin"
                )

        # 7. Assigned Staff
        if 'assigned_staff_id' in data:
            new_staff_id = data['assigned_staff_id']
            if not new_staff_id or str(new_staff_id).strip() in ['', 'null', '0', 'unassigned']:
                old_staff = order.assigned_staff
                order.assigned_staff = None
                if order.status == Order.Status.WITH_DESIGNER:
                    order.status = Order.Status.IN_DESIGN
                order.unassigned_since = timezone.now()
                order.assigned_at = None
                OrderMilestone.objects.create(
                    order=order,
                    stage=f"Unassigned to Open Pool by Studio Admin (Previously: {old_staff.username if old_staff else 'None'})"
                )
            else:
                staff_user = User.objects.filter(id=int(new_staff_id), role__in=[User.Role.STAFF, User.Role.STAFF_MANAGER]).first() if str(new_staff_id).isdigit() else None
                if staff_user and staff_user != order.assigned_staff:
                    order.assigned_staff = staff_user
                    order.assigned_at = timezone.now()
                    order.unassigned_since = None
                    if staff_user.role == User.Role.STAFF_MANAGER:
                        order.admin_commission_percentage = Decimal('100.00')
                        order.staff_payout_price = Decimal('0.00')
                    if order.status in [Order.Status.IN_DESIGN, Order.Status.AWAITING_PAYMENT]:
                        order.status = Order.Status.WITH_DESIGNER
                    OrderMilestone.objects.create(
                        order=order,
                        stage=f"Assigned to Modeller: {staff_user.get_full_name() or staff_user.username}"
                    )
                    create_notification(
                        recipient=staff_user,
                        title=f"Order Updated & Assigned: #{order.id}",
                        body=f"Studio Admin assigned Order #{order.id} to you.",
                        notification_type="general",
                        related_order=order
                    )

        # 8. Notes
        if 'admin_call_notes' in data:
            order.admin_call_notes = data['admin_call_notes']
            if req:
                req.admin_call_notes = data['admin_call_notes']

        if 'admin_review_notes' in data:
            order.admin_review_notes = data['admin_review_notes']

        order.save()
        if req:
            req.save()

        return Response(AdminOrderSerializer(order, context={'request': request}).data)

    # ADMIN CANCEL ORDER
    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='cancel')
    def cancel_order(self, request, pk=None):
        order = self.get_object()
        if getattr(order, 'is_deleted', False):
            return Response({"error": "Cannot cancel a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        reason = request.data.get('reason', 'Cancelled by Studio Super Admin.')

        order.status = Order.Status.CANCELLED
        order.save(update_fields=['status'])

        OrderMilestone.objects.create(
            order=order,
            stage=f"Order Cancelled: {reason[:120]}"
        )

        # Notify client
        if order.client:
            create_notification(
                recipient=order.client,
                title=f"Order #{order.id} Cancelled",
                body=f"Your order #{order.id} has been cancelled by the studio. Reason: {reason}",
                notification_type="general",
                related_order=order
            )

        # Notify assigned staff
        if order.assigned_staff:
            create_notification(
                recipient=order.assigned_staff,
                title=f"Assignment Cancelled: Order #{order.id}",
                body=f"Order #{order.id} on your workbench has been cancelled.",
                notification_type="general",
                related_order=order
            )

        return Response({
            "message": f"Order #{order.id} has been successfully cancelled.",
            "order": AdminOrderSerializer(order, context={'request': request}).data
        })

    # ADMIN SOFT-DELETE ORDER
    def destroy(self, request, *args, **kwargs):
        if getattr(request.user, 'role', '') != 'admin' and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden. Only Studio Super Admins can delete orders."}, status=status.HTTP_403_FORBIDDEN)

        instance = self.get_object()
        order_id = instance.id

        try:
            # Soft delete order: do NOT modify or delete existing Payment, PaymentStage, Settlement, Purchase, milestone or deliverable records
            instance.is_deleted = True
            instance.deleted_at = timezone.now()
            instance.save(update_fields=['is_deleted', 'deleted_at'])

            return Response(
                {"message": f"Order #{order_id} has been soft-deleted."},
                status=status.HTTP_200_OK
            )
        except Exception as e:
            return Response(
                {"error": f"Failed to delete order #{order_id}: {str(e)}"},
                status=status.HTTP_400_BAD_REQUEST
            )


class RevisionRequestViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = RevisionRequestSerializer
    queryset = RevisionRequest.objects.all().select_related('order', 'client', 'addressed_by')

    def get_queryset(self):
        user = self.request.user
        if getattr(user, 'role', '') in ['admin', 'staff'] or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False):
            return RevisionRequest.objects.all().select_related('order', 'client', 'addressed_by').order_by('-created_at')
        return RevisionRequest.objects.filter(client=user).select_related('order', 'client', 'addressed_by').order_by('-created_at')

    def partial_update(self, request, *args, **kwargs):
        if getattr(request.user, 'role', '') not in ['admin', 'staff'] and not getattr(request.user, 'is_staff', False) and not getattr(request.user, 'is_superuser', False):
            return Response({"error": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
        instance = self.get_object()
        new_status = request.data.get('status')
        if new_status:
            instance.status = new_status
            if new_status == RevisionRequest.Status.ADDRESSED:
                instance.addressed_at = timezone.now()
                instance.addressed_by = request.user
            instance.save()
        return Response(RevisionRequestSerializer(instance, context={'request': request}).data)
