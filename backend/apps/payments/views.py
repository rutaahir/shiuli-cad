import json
import hmac
import hashlib
import uuid
import logging
import razorpay
from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response

from apps.core.permissions import IsAdmin, IsStaff, IsStaffOrAdmin
from apps.custom_orders.models import Order
from .models import Payment, Settlement, PaymentPlanTemplate, OrderPaymentStage, Purchase
from .serializers import PaymentSerializer, SettlementSerializer, PaymentPlanTemplateSerializer, OrderPaymentStageSerializer
from .services import get_payment_gateway, process_stage_payment_success, process_full_order_payment_success

from apps.catalog.pricing_service import get_usd_to_inr_rate

logger = logging.getLogger(__name__)

def _to_usd_str(val, currency=None):
    if not val:
        return "$0.00"
    try:
        f_val = float(val)
        if currency == 'USD' or f_val <= 500:
            return f"${f_val:,.2f}"
        usd = round(f_val / get_usd_to_inr_rate(), 2)
        return f"${usd:,.2f}"
    except Exception:
        return "$0.00"


class PaymentPlanTemplateViewSet(viewsets.ModelViewSet):
    queryset = PaymentPlanTemplate.objects.all()
    serializer_class = PaymentPlanTemplateSerializer
    permission_classes = [IsAdmin]
    pagination_class = None


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def pay_stage_payment(request):
    stage_id = request.data.get('stage_id')
    if not stage_id:
        return Response({"error": "stage_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        stage = OrderPaymentStage.objects.get(id=stage_id, order__client=request.user)
    except OrderPaymentStage.DoesNotExist:
        return Response({"error": "Payment stage not found or not owned by user."}, status=status.HTTP_404_NOT_FOUND)

    if getattr(stage.order, 'is_deleted', False):
        return Response({"error": "Cannot pay for a deleted order."}, status=status.HTTP_404_NOT_FOUND)

    if stage.status == OrderPaymentStage.Status.PAID:
        return Response({"error": "This stage has already been paid."}, status=status.HTTP_400_BAD_REQUEST)

    process_stage_payment_success(stage)
    return Response({
        "message": f"Successfully paid '{stage.label}' (₹{stage.amount} INR)",
        "stage": OrderPaymentStageSerializer(stage).data
    })


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def pay_full_order_payment(request):
    order_id = request.data.get('order_id')
    if not order_id:
        return Response({"error": "order_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        order = Order.objects.get(id=order_id, client=request.user)
    except Order.DoesNotExist:
        return Response({"error": "Order not found or does not belong to you."}, status=status.HTTP_404_NOT_FOUND)

    if getattr(order, 'is_deleted', False):
        return Response({"error": "Cannot pay for a deleted order."}, status=status.HTTP_404_NOT_FOUND)

    transaction_id = request.data.get('transaction_id')
    payment_method = request.data.get('payment_method', 'upi')
    payment_details = request.data.get('payment_details', '')

    from .services import process_full_order_payment_success
    result = process_full_order_payment_success(
        order,
        transaction_id=transaction_id,
        payment_method=payment_method,
        payment_details=payment_details
    )
    return Response({
        "message": f"Order #{order.id} completely settled in full!",
        "order_id": order.id,
        "stages_paid": result.get('stages_paid', 0),
        "total_amount": float(order.total_price)
    })



@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def standard_create_order(request):
    """
    POST /api/create-order or /api/create-order/
    Calls Razorpay API: POST https://api.razorpay.com/v1/orders
    Request: { amount (paise), currency, receipt, notes? }
    Return: { order_id, amount, currency }
    Minimum amount: 100 paise
    """
    key_id = getattr(settings, 'RAZORPAY_KEY_ID', '').strip()
    key_secret = getattr(settings, 'RAZORPAY_KEY_SECRET', '').strip()

    if not key_id or not key_secret:
        return Response({"error": "Razorpay credentials not configured on server."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    raw_amount = request.data.get('amount')
    if raw_amount is None:
        raw_amount = request.data.get('amount_paise')
    if raw_amount is None:
        return Response({"error": "amount is required (in paise)."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        amount_paise = int(round(float(raw_amount)))
    except (ValueError, TypeError):
        return Response({"error": "Invalid amount format. Must be numeric value in paise."}, status=status.HTTP_400_BAD_REQUEST)

    if amount_paise < 100:
        return Response({"error": "Amount must be at least 100 paise (₹1.00)."}, status=status.HTTP_400_BAD_REQUEST)

    currency = (request.data.get('currency') or 'INR').upper()
    receipt = str(request.data.get('receipt') or f"rcpt_{uuid.uuid4().hex[:12]}")
    notes = request.data.get('notes', {})
    if not isinstance(notes, dict):
        notes = {'notes': str(notes)}

    try:
        client = razorpay.Client(auth=(key_id, key_secret))
        order_payload = {
            'amount': amount_paise,
            'currency': currency,
            'receipt': receipt,
            'notes': notes
        }
        rzp_order = client.order.create(data=order_payload)
        order_id = rzp_order.get('id')

        # Link order if related order_id or stage_id is present
        order_fk_id = request.data.get('order_id')
        stage_fk_id = request.data.get('stage_id')
        payment_type = request.data.get('payment_type', 'advance')
        if order_fk_id or stage_fk_id:
            try:
                order_obj = Order.objects.filter(id=order_fk_id).first() if order_fk_id else None
                stage_obj = OrderPaymentStage.objects.filter(id=stage_fk_id).first() if stage_fk_id else None
                if stage_obj and not order_obj:
                    order_obj = stage_obj.order
                if order_obj:
                    raw_charge = round(amount_paise / 100.0, 2)
                    order_curr = getattr(order_obj, 'currency', 'USD') or 'USD'
                    stored_amount = raw_charge
                    details_note = ""
                    if order_curr == 'USD' and str(currency).upper() == 'INR':
                        if stage_obj:
                            stored_amount = float(stage_obj.amount)
                        elif payment_type == 'full':
                            unpaid_stages = order_obj.payment_stages.exclude(status=OrderPaymentStage.Status.PAID)
                            if unpaid_stages.exists():
                                stored_amount = round(sum(float(s.amount) for s in unpaid_stages), 2)
                            else:
                                stored_amount = float(order_obj.total_price)
                        else:
                            rate = float(getattr(order_obj, 'exchange_rate', None) or get_usd_to_inr_rate())
                            stored_amount = round(raw_charge / rate, 2)
                        details_note = f"Razorpay INR ₹{raw_charge:,.2f}"

                    Payment.objects.create(
                        order=order_obj,
                        payment_stage=stage_obj,
                        payment_type=payment_type,
                        amount=stored_amount,
                        gateway_transaction_id=order_id,
                        payment_details=details_note,
                        status=Payment.Status.PENDING
                    )
            except Exception:
                pass

        return Response({
            "order_id": order_id,
            "amount": rzp_order.get('amount', amount_paise),
            "currency": rzp_order.get('currency', currency),
            "key_id": key_id,
            "receipt": receipt,
            "razorpay_order_id": order_id
        }, status=status.HTTP_201_CREATED)

    except razorpay.errors.BadRequestError as e:
        return Response({"error": f"Razorpay bad request error: {str(e)}"}, status=status.HTTP_400_BAD_REQUEST)
    except razorpay.errors.ServerError as e:
        return Response({"error": f"Razorpay server error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    except Exception as e:
        err_msg = str(e)
        err_lower = err_msg.lower()
        if 'auth' in err_lower or 'unauthorized' in err_lower or '401' in err_lower:
            return Response({"error": f"Razorpay authentication failed: {err_msg}"}, status=status.HTTP_401_UNAUTHORIZED)
        return Response({"error": f"Failed to create Razorpay order: {err_msg}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def standard_verify_payment(request):
    """
    POST /api/verify-payment or /api/verify-payment/
    Algorithm: HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
    Compare generated signature with razorpay_signature
    Return success only if signatures match
    """
    key_secret = getattr(settings, 'RAZORPAY_KEY_SECRET', '').strip()
    if not key_secret:
        return Response({"error": "Razorpay secret key not configured on server."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    order_id = request.data.get('order_id') or request.data.get('razorpay_order_id')
    payment_id = request.data.get('payment_id') or request.data.get('razorpay_payment_id')
    signature = request.data.get('signature') or request.data.get('razorpay_signature')

    # Missing fields check
    missing = []
    if not order_id: missing.append("order_id")
    if not payment_id: missing.append("payment_id")
    if not signature: missing.append("signature")
    if missing:
        return Response({
            "error": f"Missing required fields: {', '.join(missing)} are required."
        }, status=status.HTTP_400_BAD_REQUEST)

    # HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
    message = f"{order_id}|{payment_id}".encode('utf-8')
    generated_signature = hmac.new(
        key_secret.encode('utf-8'),
        message,
        hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(generated_signature, signature):
        return Response({
            "status": "failure",
            "error": "Signature mismatch. Cryptographic payment verification failed."
        }, status=status.HTTP_400_BAD_REQUEST)

    # Valid signature! Update Payment / Order / Stage state
    payment = Payment.objects.filter(gateway_transaction_id=order_id).first()
    if not payment:
        payment = Payment.objects.filter(gateway_transaction_id=payment_id).first()

    if payment:
        if payment.status != Payment.Status.SUCCESS:
            payment.status = Payment.Status.SUCCESS
            payment.gateway_transaction_id = payment_id
            payment.save(update_fields=['status', 'gateway_transaction_id'])
            if payment.payment_stage:
                process_stage_payment_success(payment.payment_stage, transaction_id=payment_id)
            elif payment.order:
                if payment.payment_type == Payment.PaymentType.FULL:
                    from .services import process_full_order_payment_success
                    process_full_order_payment_success(payment.order, transaction_id=payment_id)
                elif payment.payment_type in [Payment.PaymentType.ADVANCE, Payment.PaymentType.STAGE]:
                    first_stage = payment.order.payment_stages.filter(order_index=0).first()
                    if first_stage:
                        process_stage_payment_success(first_stage, transaction_id=payment_id)

    return Response({
        "status": "success",
        "message": "Payment verified successfully.",
        "order_id": order_id,
        "payment_id": payment_id
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def create_payment_session(request):
    order_id = request.data.get('order_id')
    stage_id = request.data.get('stage_id')
    payment_type = request.data.get('payment_type', 'advance')

    # If pure amount provided without order/stage id, route to standard create order
    if not order_id and not stage_id and (request.data.get('amount') or request.data.get('amount_paise')):
        return standard_create_order(request)

    order = None
    stage = None
    if stage_id:
        try:
            if request.user.is_authenticated:
                stage = OrderPaymentStage.objects.get(id=stage_id, order__client=request.user)
            else:
                stage = OrderPaymentStage.objects.get(id=stage_id)
            order = stage.order
            if getattr(order, 'is_deleted', False):
                return Response({"error": "Cannot checkout for a deleted order."}, status=status.HTTP_404_NOT_FOUND)
            amount = stage.amount
            payment_type = f"stage_{stage.order_index}"
        except OrderPaymentStage.DoesNotExist:
            return Response({"error": "Payment stage not found or not owned by you."}, status=status.HTTP_404_NOT_FOUND)
    elif order_id:
        try:
            if request.user.is_authenticated:
                order = Order.objects.get(id=order_id, client=request.user)
            else:
                order = Order.objects.get(id=order_id)
            if getattr(order, 'is_deleted', False):
                return Response({"error": "Cannot checkout for a deleted order."}, status=status.HTTP_404_NOT_FOUND)
        except Order.DoesNotExist:
            return Response({"error": "Order not found or does not belong to you."}, status=status.HTTP_404_NOT_FOUND)

        if payment_type == 'advance':
            amount = order.advance_amount if order.advance_amount > 0 else (order.total_price * 0.5)
        elif payment_type == 'balance':
            amount = order.total_price - order.advance_amount
        else:
            amount = order.total_price
    else:
        return Response({"error": "order_id, stage_id, or amount is required."}, status=status.HTTP_400_BAD_REQUEST)

    gateway = get_payment_gateway()
    session_data = gateway.create_payment_session(order, payment_type, amount)

    if stage:
        payment_id = session_data.get('payment_id')
        if payment_id:
            Payment.objects.filter(id=payment_id).update(payment_stage=stage)

    return Response(session_data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def verify_payment(request):
    # Support standard verification directly
    signature = request.data.get('signature') or request.data.get('razorpay_signature')
    order_id = request.data.get('order_id') or request.data.get('razorpay_order_id')
    payment_id = request.data.get('payment_id') or request.data.get('razorpay_payment_id')

    if signature and (order_id or payment_id):
        return standard_verify_payment(request)

    gateway = get_payment_gateway()
    success, message, payment = gateway.verify_payment(request.data)

    if not success:
        return Response({"error": message}, status=status.HTTP_400_BAD_REQUEST)

    return Response({
        "message": message,
        "payment": PaymentSerializer(payment).data if payment else {}
    })


@csrf_exempt
@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def razorpay_webhook(request):
    """
    POST /api/payments/webhook/
    Handles incoming Razorpay webhook events with signature verification and idempotency.
    """
    webhook_secret = getattr(settings, 'RAZORPAY_WEBHOOK_SECRET', '').strip()
    signature = request.headers.get('X-Razorpay-Signature')
    body = request.body

    if webhook_secret:
        if not signature:
            return Response({"error": "Missing X-Razorpay-Signature header"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            expected_signature = hmac.new(
                webhook_secret.encode('utf-8'),
                body,
                hashlib.sha256
            ).hexdigest()
            if not hmac.compare_digest(expected_signature, signature):
                return Response({"error": "Invalid webhook signature"}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({"error": f"Webhook verification error: {str(e)}"}, status=status.HTTP_400_BAD_REQUEST)

    try:
        data = json.loads(body.decode('utf-8'))
    except Exception:
        return Response({"error": "Invalid JSON payload"}, status=status.HTTP_400_BAD_REQUEST)

    event = data.get('event')
    payload = data.get('payload', {})
    payment_entity = payload.get('payment', {}).get('entity', {})
    payment_id = payment_entity.get('id')
    order_id = payment_entity.get('order_id')

    # Idempotency check: verify if payment_id already processed
    if payment_id:
        existing_payment = Payment.objects.filter(gateway_transaction_id=payment_id, status=Payment.Status.SUCCESS).first()
        if existing_payment:
            return Response({"status": "already_processed", "payment_id": payment_id})

    if event == 'payment.captured':
        payment = None
        if order_id:
            payment = Payment.objects.filter(gateway_transaction_id=order_id).first()
        if not payment and payment_id:
            payment = Payment.objects.filter(gateway_transaction_id=payment_id).first()

        if payment:
            gateway = get_payment_gateway()
            gateway.verify_payment({
                'payment_id': payment.id,
                'gateway_transaction_id': payment_id,
                'status': 'success'
            })
            return Response({"status": "captured", "payment_id": payment_id})

    return Response({"status": "received", "event": event})


@api_view(['POST'])
@permission_classes([IsStaffOrAdmin])
def admin_approve_custom_payment(request, payment_id):
    """
    POST /api/payments/<id>/admin-approve/
    Admin confirms receipt of a custom order payment (Cash, Cheque, UPI).
    Marks Payment status as SUCCESS and processes stage completion without prematurely enabling downloads.
    """
    try:
        payment = Payment.objects.select_related('order', 'payment_stage').get(id=payment_id)
    except Payment.DoesNotExist:
        return Response({"error": "Payment record not found."}, status=status.HTTP_404_NOT_FOUND)

    if payment.order and getattr(payment.order, 'is_deleted', False):
        return Response({"error": "Cannot approve payment for a deleted order."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        payment.status = Payment.Status.SUCCESS
        payment.admin_verified_at = timezone.now()
        payment.admin_verified_by = request.user
        payment.save(update_fields=['status', 'admin_verified_at', 'admin_verified_by'])

        order = payment.order
        if payment.payment_stage:
            process_stage_payment_success(payment.payment_stage, transaction_id=payment.gateway_transaction_id)
        elif order:
            if payment.payment_type == Payment.PaymentType.FULL:
                process_full_order_payment_success(order, transaction_id=payment.gateway_transaction_id)
            elif payment.payment_type in [Payment.PaymentType.ADVANCE, Payment.PaymentType.STAGE]:
                first_stage = order.payment_stages.filter(order_index=0).first()
                if first_stage:
                    process_stage_payment_success(first_stage, transaction_id=payment.gateway_transaction_id)

        # Check if order is now 100% fully paid
        is_fully_paid = False
        if order:
            stages = order.payment_stages.all()
            is_fully_paid = bool(order.balance_paid or (stages.exists() and all(s.status == 'paid' for s in stages)))

        return Response({
            "message": f"Payment #{payment.id} verified and approved successfully.",
            "payment_id": payment.id,
            "is_order_fully_paid": is_fully_paid
        }, status=status.HTTP_200_OK)
    except Exception as exc:
        logger.exception("Error during admin payment approval: %s", exc)
        return Response({
            "error": f"Failed to complete payment verification: {str(exc)}"
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['POST'])
@permission_classes([IsStaffOrAdmin])
def admin_decline_custom_payment(request, payment_id):
    """
    POST /api/payments/<id>/admin-decline/
    Admin declines verification of a custom order payment (Cash, Cheque, UPI).
    Marks Payment status as DECLINED, stores reason, and alerts client.
    """
    try:
        payment = Payment.objects.select_related('order', 'order__client', 'payment_stage').get(id=payment_id)
    except Payment.DoesNotExist:
        return Response({"error": "Payment record not found."}, status=status.HTTP_404_NOT_FOUND)

    reason = (request.data.get('reason') or '').strip()
    if not reason:
        reason = "Payment proof could not be verified in bank records."

    now = timezone.now()
    payment.status = Payment.Status.DECLINED
    payment.decline_reason = reason
    payment.declined_at = now
    payment.declined_by = request.user
    payment.save(update_fields=['status', 'decline_reason', 'declined_at', 'declined_by'])

    # Send Notification to client
    if payment.order and payment.order.client:
        try:
            from apps.notifications.models import Notification
            Notification.objects.create(
                recipient=payment.order.client,
                title=f"Payment Verification Declined — Order #{payment.order.order_number}",
                body=f"Your payment proof of ₹{payment.amount:,.2f} for Order #{payment.order.order_number} was declined. Reason: {reason}. Please re-submit payment details.",
                notification_type="payment_declined",
                related_order=payment.order
            )
        except Exception as notif_err:
            print(f"[NOTIFICATION WARNING] {notif_err}")

    return Response({
        "message": f"Payment #{payment.id} has been declined.",
        "payment_id": payment.id,
        "status": "declined",
        "decline_reason": reason
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsStaffOrAdmin])
def incoming_gateway_logs(request):
    """Returns combined incoming client payment transactions (Payments & Product Purchases) for Financial Gateway Audit."""
    from collections import OrderedDict
    from .models import Purchase
    from apps.custom_orders.services import cleanup_expired_unpaid_custom_orders
    usd_to_inr_rate = get_usd_to_inr_rate()
    try:
        cleanup_expired_unpaid_custom_orders()
    except Exception:
        pass
    logs = []

    # 1. Custom Orders & Nested Transactions
    from apps.custom_orders.models import Order
    from apps.payments.models import Settlement
    orders_map = OrderedDict()

    # Query all active/non-deleted custom Orders
    all_orders = Order.objects.filter(is_deleted=False).select_related('client', 'assigned_staff').prefetch_related('payment_stages', 'payments').order_by('-created_at')
    for ord_obj in all_orders:
        orders_map[ord_obj.id] = {
            'order': ord_obj,
            'payments': list(ord_obj.payments.all().order_by('-created_at'))
        }

    # Also capture any historical payments for orders that might have been processed
    extra_payments = Payment.objects.exclude(order_id__in=orders_map.keys()).select_related('order', 'order__client', 'payment_stage').order_by('-created_at')
    for p in extra_payments:
        oid = p.order_id or f"pay_{p.id}"
        if oid not in orders_map:
            orders_map[oid] = {
                'order': p.order,
                'payments': []
            }
        orders_map[oid]['payments'].append(p)

    for oid, group in orders_map.items():
        order = group['order']
        order_payments = group['payments']

        # Skip unpaid awaiting-payment custom orders that have NO payment or proof submitted yet
        # (They must only become active/count toward Admin income after payment or submission.)
        if (
            order
            and order.order_type == Order.OrderType.CUSTOM
            and order.status == Order.Status.AWAITING_PAYMENT
            and not order.advance_paid
            and not order.balance_paid
            and len(order_payments) == 0
        ):
            continue

        client_name = f"{order.client.first_name} {order.client.last_name}".strip() or order.client.username if (order and order.client) else "Client"
        client_email = order.client.email if (order and order.client) else ""

        item_title = f"Order #{order.id}" if order else "Custom Order"
        if order and order.order_type == 'file_edit':
            item_title = f"Order #{order.id} • CAD File Modification"
        elif order and order.product:
            item_title = f"Order #{order.id} • {order.product.title}"
        elif order and order.custom_request:
            item_title = f"Order #{order.id} • Bespoke CAD Design"

        def _to_usd_num(v, ord_ref=None):
            if v is None:
                return 0.0
            f = float(v)
            if f == 0:
                return 0.0
            curr = getattr(ord_ref, 'currency', None) if ord_ref else None
            if curr == 'USD' or f <= 500:
                return round(f, 2)
            return round(f / usd_to_inr_rate, 2)

        def _payment_to_usd_num(pay_obj, ord_ref, ord_total_usd):
            raw_amt = float(pay_obj.amount or 0)
            if raw_amt == 0:
                return 0.0
            ord_c = getattr(ord_ref, 'currency', None) if ord_ref else None
            # Detect legacy Razorpay payments where INR amount (e.g. 556.00) was stored on a USD order (e.g. $6.00)
            if ord_c == 'USD':
                is_inr_recorded = (
                    (ord_total_usd > 0 and raw_amt > ord_total_usd * 1.5)
                    or ('Razorpay INR' in (pay_obj.payment_details or ''))
                )
                if not is_inr_recorded:
                    return round(raw_amt, 2)
                if pay_obj.payment_stage:
                    return round(float(pay_obj.payment_stage.amount), 2)
                rate = float(getattr(ord_ref, 'exchange_rate', None) or usd_to_inr_rate)
                approx_usd = round(raw_amt / rate, 2)
                if pay_obj.payment_type == Payment.PaymentType.FULL and ord_total_usd > 0:
                    return ord_total_usd if approx_usd >= ord_total_usd * 0.9 else approx_usd
                return approx_usd
            return _to_usd_num(raw_amt, ord_ref)

        order_curr = getattr(order, 'currency', None) if order else None
        order_total_raw = float(order.total_price) if (order and order.total_price) else 0.0
        order_total_usd = _to_usd_num(order_total_raw, order)
        order_stages = list(order.payment_stages.all().order_by('order_index')) if order else []
        total_stages_count = len(order_stages)
        paid_stages = [s for s in order_stages if s.status == 'paid']
        paid_stages_count = len(paid_stages)

        # Check full payment & calculate verified collected amount (normalized to USD)
        has_successful_full_payment = any(p.payment_type == Payment.PaymentType.FULL and p.status == Payment.Status.SUCCESS for p in order_payments)
        if order and (order.balance_paid or has_successful_full_payment or (total_stages_count > 0 and paid_stages_count == total_stages_count)):
            order_paid_usd = order_total_usd
            is_order_fully_paid = True
        else:
            if total_stages_count > 0:
                order_paid_usd = sum(_to_usd_num(s.amount, order) for s in paid_stages)
            else:
                order_paid_usd = sum(_payment_to_usd_num(p, order, order_total_usd) for p in order_payments if p.status == Payment.Status.SUCCESS)
            order_paid_usd = round(min(order_total_usd, order_paid_usd) if order_total_usd > 0 else order_paid_usd, 2)
            is_order_fully_paid = bool(order and order.status == 'completed') or (order_paid_usd >= order_total_usd and order_total_usd > 0)

        order_remaining_usd = max(0.0, round(order_total_usd - order_paid_usd, 2))
        order_total_val = order_total_usd
        order_paid_val = order_paid_usd
        order_remaining_val = order_remaining_usd
        is_salaried_manager = bool(order and order.assigned_staff and getattr(order.assigned_staff, 'role', None) == 'staff_manager')
        settlement_obj = Settlement.objects.filter(order=order).first() if (order and not is_salaried_manager) else None
        if is_salaried_manager:
            staff_payout_val = 0.0
            staff_payout_paid = 0.0
            staff_payout_status = 'salaried'
        elif settlement_obj:
            staff_payout_val = _to_usd_num(settlement_obj.amount, order)
            staff_payout_paid = _to_usd_num(settlement_obj.amount_paid or 0, order)
            staff_payout_status = settlement_obj.status
        elif order and order.staff_payout_price is not None:
            staff_payout_val = _to_usd_num(order.staff_payout_price, order)
            staff_payout_paid = 0.0
            staff_payout_status = 'pending'
        elif order and order.assigned_staff:
            staff_payout_val = _to_usd_num(order.calculate_staff_payout(), order)
            staff_payout_paid = 0.0
            staff_payout_status = 'pending'
        else:
            staff_payout_val = 0.0
            staff_payout_paid = 0.0
            staff_payout_status = 'unassigned'

        admin_margin_val = max(0.0, round(order_total_usd - staff_payout_val, 2))
        staff_percent = round((staff_payout_val / order_total_usd) * 100) if order_total_usd > 0 else 0
        admin_percent = round((admin_margin_val / order_total_usd) * 100) if order_total_usd > 0 else 100

        assigned_staff_name = f"{order.assigned_staff.first_name} {order.assigned_staff.last_name}".strip() or order.assigned_staff.username if (order and order.assigned_staff) else "Unassigned Modeller"
        assigned_staff_role = getattr(order.assigned_staff, 'role', 'CAD Designer') if (order and order.assigned_staff) else ""
        assigned_staff_id = order.assigned_staff.id if (order and order.assigned_staff) else None

        # Build stages representation
        stages_data = []
        for s in order_stages:
            stages_data.append({
                'id': s.id,
                'order_index': s.order_index,
                'step_number': s.order_index + 1,
                'label': s.label,
                'percentage': float(s.percentage),
                'amount': float(s.amount),
                'amount_disp': _to_usd_str(s.amount, order_curr),
                'status': s.status,
                'paid_at': s.paid_at.strftime('%b %d, %Y, %I:%M %p') if s.paid_at else None,
            })

        # Build nested transactions representation
        transactions_data = []
        for p in order_payments:
            screenshot_url = request.build_absolute_uri(p.payment_screenshot.url) if p.payment_screenshot else None
            stage_label = p.payment_stage.label if p.payment_stage else p.get_payment_type_display()
            is_stg = bool(p.payment_stage or p.payment_type in [Payment.PaymentType.ADVANCE, Payment.PaymentType.STAGE])
            stg_pct = float(p.payment_stage.percentage) if p.payment_stage else (10.0 if p.payment_type == Payment.PaymentType.ADVANCE else None)
            stg_idx = (p.payment_stage.order_index + 1) if p.payment_stage else 1

            p_usd_val = _payment_to_usd_num(p, order, order_total_usd)
            transactions_data.append({
                'id': f"PAY-{p.id}",
                'payment_id': p.id,
                'order_id': order.id if order else p.order_id,
                'order_number': getattr(order, 'order_number', f"ORD-{order.id}" if order else ""),
                'item_title': item_title,
                'client': client_name,
                'client_email': client_email,
                'amount': _to_usd_str(p_usd_val, 'USD'),
                'amount_raw': p_usd_val,
                'payment_type': p.payment_type,
                'type': stage_label,
                'ref': p.gateway_transaction_id or f"pay_tx_{p.id}",
                'payment_method': p.payment_method or "upi",
                'payment_details': p.payment_details or "",
                'screenshot': screenshot_url,
                'status': p.get_status_display(),
                'raw_status': p.status,
                'decline_reason': p.decline_reason or "",
                'declined_at': getattr(p, 'declined_at', None).isoformat() if getattr(p, 'declined_at', None) else None,
                'can_approve': p.status == 'pending',
                'can_decline': p.status == 'pending',
                'is_stage_payment': is_stg,
                'stage_name': stage_label,
                'stage_percentage': stg_pct,
                'stage_order_index': stg_idx,
                'is_order_fully_paid': is_order_fully_paid,
                'date': p.created_at.strftime('%b %d, %Y, %I:%M %p'),
                'created_at_iso': p.created_at.isoformat()
            })

        has_pending = any(t['raw_status'] == 'pending' for t in transactions_data)
        pending_count = sum(1 for t in transactions_data if t['raw_status'] == 'pending')

        if has_pending:
            order_status_display = f"Pending Verification ({pending_count})"
            raw_status = "pending"
        elif is_order_fully_paid:
            order_status_display = "100% Fully Settled"
            raw_status = "paid"
        elif order_paid_val > 0:
            order_status_display = f"Part Payment ({_to_usd_str(order_paid_val, 'USD')} Paid)"
            raw_status = "partial"
        else:
            order_status_display = "Awaiting Payment"
            raw_status = "unpaid"

        latest_txn = transactions_data[0] if transactions_data else None

        logs.append({
            'id': f"ORD-{order.id}" if order else f"PAY-GRP-{oid}",
            'entry_type': 'order',
            'order_id': order.id if order else oid,
            'order_number': getattr(order, 'order_number', f"ORD-{order.id}" if order else ""),
            'item_title': item_title,
            'client': client_name,
            'client_email': client_email,
            'amount': _to_usd_str(order_total_val, 'USD'),
            'amount_raw': order_total_val,
            'type': f"Custom Order ({total_stages_count} Stages)" if total_stages_count > 0 else "Custom Order",
            'ref': latest_txn['ref'] if latest_txn else (f"ord_{order.id}" if order else f"pay_{oid}"),
            'payment_method': latest_txn['payment_method'] if latest_txn else "upi",
            'payment_details': latest_txn['payment_details'] if latest_txn else "",
            'screenshot': latest_txn['screenshot'] if latest_txn else None,
            'status': order_status_display,
            'raw_status': raw_status,
            'can_approve': has_pending,
            'can_decline': has_pending,
            'has_pending_transactions': has_pending,
            'pending_transactions_count': pending_count,
            'is_stage_payment': total_stages_count > 0,
            'paid_stages_count': paid_stages_count,
            'total_stages_count': total_stages_count,
            'order_total_val': order_total_val,
            'order_total_amount': _to_usd_str(order_total_val, 'USD'),
            'order_paid_val': order_paid_val,
            'order_paid_amount': _to_usd_str(order_paid_val, 'USD'),
            'order_remaining_val': order_remaining_val,
            'order_remaining_amount': _to_usd_str(order_remaining_val, 'USD'),
            'is_order_fully_paid': is_order_fully_paid,
            'can_send_download': is_order_fully_paid,
            'download_enabled_by_admin': order.download_enabled_by_admin if order else False,
            'stages': stages_data,
            'transactions': transactions_data,
            'date': latest_txn['date'] if latest_txn else (order.created_at.strftime('%b %d, %Y, %I:%M %p') if order else ""),
            'created_at_iso': latest_txn['created_at_iso'] if latest_txn else (order.created_at.isoformat() if order else ""),
            'assigned_staff_name': assigned_staff_name,
            'assigned_staff_role': assigned_staff_role,
            'assigned_staff_id': assigned_staff_id,
            'staff_payout_val': staff_payout_val,
            'staff_payout_amount': _to_usd_str(staff_payout_val, 'USD'),
            'staff_payout_paid': staff_payout_paid,
            'staff_payout_status': staff_payout_status,
            'admin_margin_val': admin_margin_val,
            'admin_margin_amount': _to_usd_str(admin_margin_val, 'USD'),
            'staff_percent': staff_percent,
            'admin_percent': admin_percent,
        })

    # 2. Ready CAD Product Purchases
    purchases = Purchase.objects.all().select_related('buyer', 'product', 'product__uploaded_by').order_by('-purchased_at')
    for pur in purchases:
        client_name = f"{pur.buyer.first_name} {pur.buyer.last_name}".strip() or pur.buyer.username if pur.buyer else "Client"
        client_email = pur.buyer.email if pur.buyer else ""
        item_title = pur.product.title if pur.product else "Ready CAD Design"
        screenshot_url = request.build_absolute_uri(pur.payment_screenshot.url) if pur.payment_screenshot else None
        # Normalize to USD for Admin Dashboard
        price_paid = float(pur.price_paid or 0)
        currency = (pur.currency or 'USD').upper()
        rate = float(pur.exchange_rate or usd_to_inr_rate) if pur.exchange_rate else usd_to_inr_rate

        if pur.original_price_usd and float(pur.original_price_usd) > 0:
            usd_val = float(pur.original_price_usd)
        elif currency == 'INR' or price_paid > 500:
            usd_val = round(price_paid / rate, 2)
        elif pur.product and pur.product.price:
            usd_val = float(pur.product.price)
        else:
            usd_val = price_paid

        client_amt_disp = f"₹{int(round(price_paid)):,}" if currency == 'INR' and price_paid > 100 else None

        uploader = pur.product.uploaded_by if (pur.product and pur.product.uploaded_by) else None
        uploader_role = getattr(uploader, 'role', '') if uploader else ''
        is_staff_product = bool(uploader and uploader_role == 'staff')

        if is_staff_product:
            uploader_name = f"{uploader.first_name} {uploader.last_name}".strip() or uploader.username
            # Category or product commission rate (default 20% studio admin, 80% staff)
            comm_rate = float(pur.product.commission_rate if (pur.product and pur.product.commission_rate is not None) else 20.0)
            admin_percent = int(round(comm_rate))
            if admin_percent <= 0 or admin_percent >= 100:
                admin_percent = 20
            staff_percent = 100 - admin_percent

            staff_payout_val = round(usd_val * (staff_percent / 100.0), 2)
            admin_margin_val = round(usd_val - staff_payout_val, 2)

            assigned_staff_name = uploader_name
            assigned_staff_role = f"Staff Modeller ({staff_percent}% Share)"
            assigned_staff_id = uploader.id
            staff_payout_amount = f"${staff_payout_val:,.2f}"
            admin_margin_amount = f"${admin_margin_val:,.2f}"
            staff_payout_paid = staff_payout_val if pur.status == 'paid' else 0.0
            staff_payout_status = 'settled' if pur.status == 'paid' else 'pending'
            type_label = f"Staff CAD Sale ({pur.get_license_type_display()})"
        else:
            assigned_staff_name = 'Ready CAD Catalog Asset'
            assigned_staff_role = 'Atelier Asset'
            assigned_staff_id = None
            staff_payout_val = 0.0
            staff_payout_amount = '$0.00'
            staff_payout_paid = 0.0
            staff_payout_status = 'settled'
            admin_margin_val = usd_val
            admin_margin_amount = f"${usd_val:,.2f}"
            staff_percent = 0
            admin_percent = 100
            type_label = f"Store Purchase ({pur.get_license_type_display()})"

        prod_slug = pur.product.slug if pur.product else ""
        prod_image = None
        if pur.product:
            prim_img = pur.product.images.filter(is_primary=True).first() or pur.product.images.first()
            if prim_img:
                prod_image = request.build_absolute_uri(prim_img.image.url) if prim_img.image else prim_img.image_url

        logs.append({
            'id': f"PUR-{pur.id}",
            'purchase_id': pur.id,
            'entry_type': 'purchase',
            'product_id': pur.product_id,
            'product_slug': prod_slug,
            'product_image': prod_image,
            'license_type': pur.license_type,
            'license_name': pur.get_license_type_display(),
            'client': client_name,
            'client_email': client_email,
            'item_title': item_title,
            'amount': f"${usd_val:,.2f}",
            'amount_raw': usd_val,
            'client_amount_disp': client_amt_disp,
            'type': type_label,
            'ref': pur.payment_transaction_id or f"pur_tx_{pur.id}",
            'payment_method': pur.payment_method or "upi",
            'payment_details': pur.payment_details or "",
            'screenshot': screenshot_url,
            'status': pur.get_status_display(),
            'raw_status': pur.status,
            'decline_reason': pur.decline_reason or "",
            'declined_at': pur.declined_at.isoformat() if pur.declined_at else None,
            'can_approve': pur.status == 'pending',
            'can_decline': pur.status == 'pending',
            'download_enabled_by_admin': pur.download_enabled_by_admin,
            'is_stage_payment': False,
            'is_order_fully_paid': pur.status == 'paid',
            'can_send_download': pur.status == 'pending',
            'date': pur.purchased_at.strftime('%b %d, %Y, %I:%M %p'),
            'created_at_iso': pur.purchased_at.isoformat(),
            'assigned_staff_name': assigned_staff_name,
            'assigned_staff_role': assigned_staff_role,
            'assigned_staff_id': assigned_staff_id,
            'staff_payout_val': staff_payout_val,
            'staff_payout_amount': staff_payout_amount,
            'staff_payout_paid': staff_payout_paid,
            'staff_payout_status': staff_payout_status,
            'admin_margin_val': admin_margin_val,
            'admin_margin_amount': admin_margin_amount,
            'staff_percent': staff_percent,
            'admin_percent': admin_percent,
        })

    # 3. CAD File Edit Modifications
    try:
        from apps.file_edits.models import FileEditRequest
        file_edits = FileEditRequest.objects.filter(agreed_price__isnull=False).select_related('client', 'cad_order').order_by('-created_at')
        for fe in file_edits:
            order_obj = getattr(fe, 'cad_order', None) or getattr(fe, 'converted_order', None)
            if order_obj and order_obj.payments.exists():
                continue

            client_name = fe.contact_name or (f"{fe.client.first_name} {fe.client.last_name}".strip() or fe.client.username if fe.client else "Client")
            client_email = fe.contact_email or (fe.client.email if fe.client else "")
            is_usd = (fe.currency or 'USD').upper() == 'USD'
            amt_usd = round(float(fe.agreed_price), 2) if is_usd else round(float(fe.agreed_price) / usd_to_inr_rate, 2)
            amt_inr = int(round(amt_usd * usd_to_inr_rate))
            amt_disp = f"${amt_usd:,.2f} (≈ ₹{amt_inr:,})"
            
            fe_status_display = "Converted to Order" if order_obj else ("Agreement Active" if fe.status == 'agreed' else fe.status.title())
            fe_staff_payout = round(amt_usd * 0.70, 2)
            fe_admin_margin = round(amt_usd * 0.30, 2)
            logs.append({
                'id': f"FED-{fe.id}",
                'entry_type': 'file_edit',
                'client': client_name,
                'client_email': client_email,
                'item_title': f"CAD File Edit #{fe.id} ({fe.original_file_format.upper()})",
                'amount': amt_disp,
                'amount_raw': amt_usd,
                'type': f"CAD Modification ({fe.original_file_format.upper()})",
                'ref': f"fed_tx_{fe.id}",
                'payment_method': "online",
                'payment_details': "Official CAD Modification Agreement",
                'screenshot': None,
                'status': fe_status_display,
                'raw_status': 'converted' if order_obj else ('agreed' if fe.status == 'agreed' else fe.status),
                'can_approve': False,
                'can_decline': False,
                'is_stage_payment': False,
                'is_order_fully_paid': False,
                'can_send_download': False,
                'download_enabled_by_admin': False,
                'date': fe.created_at.strftime('%b %d, %Y, %I:%M %p'),
                'created_at_iso': fe.created_at.isoformat(),
                'assigned_staff_name': getattr(fe, 'assigned_designer_name', 'CAD Specialist'),
                'assigned_staff_role': 'CAD Modeller',
                'staff_payout_val': fe_staff_payout,
                'staff_payout_amount': _to_usd_str(fe_staff_payout),
                'staff_payout_paid': 0.0,
                'staff_payout_status': 'pending',
                'admin_margin_val': fe_admin_margin,
                'admin_margin_amount': _to_usd_str(fe_admin_margin),
                'staff_percent': 70,
                'admin_percent': 30,
            })
    except Exception as e:
        pass

    # Sort descending by creation date
    logs.sort(key=lambda x: x['created_at_iso'], reverse=True)
    return Response(logs, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def staff_catalog_sales(request):
    """
    List purchases for products uploaded by staff members.
    Staff sees their own product sales with 80% creator payout and 20% studio fee division.
    Admin can view all staff sales or filter by ?staff_id=<id>.
    """
    user = request.user
    role = getattr(user, 'role', '')
    is_admin = role == 'admin' or getattr(user, 'is_superuser', False)

    purchases_qs = Purchase.objects.filter(
        status=Purchase.Status.PAID,
        product__uploaded_by__isnull=False
    ).select_related('buyer', 'product', 'product__uploaded_by').order_by('-purchased_at')

    staff_id = request.query_params.get('staff_id')
    if is_admin and staff_id:
        purchases_qs = purchases_qs.filter(product__uploaded_by_id=staff_id)
    elif not is_admin or request.query_params.get('mine'):
        purchases_qs = purchases_qs.filter(product__uploaded_by=user)

    sales = []
    usd_to_inr_rate = get_usd_to_inr_rate()
    total_gross_usd = 0.0
    total_staff_net_usd = 0.0
    total_admin_fee_usd = 0.0

    for pur in purchases_qs:
        price_paid = float(pur.price_paid or 0)
        currency = (pur.currency or 'USD').upper()
        rate = float(pur.exchange_rate or usd_to_inr_rate) if pur.exchange_rate else usd_to_inr_rate

        if pur.original_price_usd and float(pur.original_price_usd) > 0:
            usd_val = float(pur.original_price_usd)
        elif currency == 'INR' or price_paid > 500:
            usd_val = round(price_paid / rate, 2)
        elif pur.product and pur.product.price:
            usd_val = float(pur.product.price)
        else:
            usd_val = price_paid

        comm_rate = float(pur.product.commission_rate if (pur.product and pur.product.commission_rate is not None) else 20.0)
        admin_pct = int(round(comm_rate))
        if admin_pct < 0 or admin_pct >= 100:
            admin_pct = 20
        staff_pct = 100 - admin_pct

        staff_earned = round(usd_val * (staff_pct / 100.0), 2)
        admin_fee = round(usd_val - staff_earned, 2)

        total_gross_usd += usd_val
        total_staff_net_usd += staff_earned
        total_admin_fee_usd += admin_fee

        uploader = pur.product.uploaded_by
        uploader_name = f"{uploader.first_name} {uploader.last_name}".strip() or uploader.username if uploader else "Staff Modeller"

        buyer_name = f"{pur.buyer.first_name} {pur.buyer.last_name}".strip() or pur.buyer.username if pur.buyer else "Customer"

        img_url = None
        if pur.product:
            prim_img = pur.product.images.filter(is_primary=True).first() or pur.product.images.first()
            if prim_img:
                img_url = request.build_absolute_uri(prim_img.image.url) if prim_img.image else prim_img.image_url

        sales.append({
            'purchase_id': pur.id,
            'purchase_ref': f"PUR-{pur.id}",
            'product_id': pur.product.id if pur.product else None,
            'product_title': pur.product.title if pur.product else "Ready CAD Design",
            'product_slug': pur.product.slug if pur.product else "",
            'product_image': img_url,
            'buyer_name': buyer_name,
            'buyer_email': pur.buyer.email if pur.buyer else "",
            'license_type': pur.get_license_type_display(),
            'gross_price_usd': usd_val,
            'admin_fee_pct': admin_pct,
            'admin_fee_usd': admin_fee,
            'staff_share_pct': staff_pct,
            'staff_earned_usd': staff_earned,
            'payment_method': pur.payment_method or "upi",
            'status': pur.status,
            'purchased_at': pur.purchased_at.strftime('%b %d, %Y, %I:%M %p'),
            'purchased_at_iso': pur.purchased_at.isoformat(),
            'staff_name': uploader_name,
            'staff_id': uploader.id if uploader else None,
        })

    return Response({
        'sales': sales,
        'count': len(sales),
        'total_gross_usd': round(total_gross_usd, 2),
        'total_staff_net_usd': round(total_staff_net_usd, 2),
        'total_admin_fee_usd': round(total_admin_fee_usd, 2),
    }, status=status.HTTP_200_OK)


class SettlementViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = SettlementSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        
        # Auto-create missing settlements for completed orders (or QC + client paid orders)
        completed_orders = Order.objects.filter(
            assigned_staff__isnull=False,
            is_deleted=False
        ).filter(
            Q(status__in=[Order.Status.COMPLETED, 'delivered']) |
            Q(status=Order.Status.PREVIEW_READY, quality_approved=True, balance_paid=True)
        )
        for ord_obj in completed_orders:
            try:
                from .services import credit_staff_for_approved_order
                credit_staff_for_approved_order(ord_obj)
            except Exception:
                pass

        role = getattr(user, 'role', None)
        is_admin = role == 'admin' or getattr(user, 'is_superuser', False)

        if is_admin and not self.request.query_params.get('mine'):
            staff_id = self.request.query_params.get('staff_id')
            if staff_id:
                return Settlement.objects.filter(staff_id=staff_id).select_related('staff', 'order').order_by('-id')
            return Settlement.objects.all().select_related('staff', 'order').order_by('-id')
        elif role == 'staff' or is_admin:
            return Settlement.objects.filter(staff=user).select_related('staff', 'order').order_by('-id')
        return Settlement.objects.none()

    @action(detail=False, methods=['post'], permission_classes=[IsStaffOrAdmin], url_path='process')
    def process_bulk(self, request):
        return self._do_process(request)

    @action(detail=False, methods=['post'], permission_classes=[IsStaffOrAdmin], url_path='process-payout')
    def process_payout(self, request):
        return self._do_process(request)

    def _do_process(self, request):
        settlement_ids = request.data.get('settlement_ids') or []
        settlement_id = request.data.get('settlement_id')
        if settlement_id and not settlement_ids:
            settlement_ids = [settlement_id]

        if not isinstance(settlement_ids, list) or not settlement_ids:
            return Response({"error": "Settlement ID or list of 'settlement_ids' is required."}, status=status.HTTP_400_BAD_REQUEST)

        payment_method = request.data.get('payment_method', 'bank_transfer')
        transaction_ref = str(request.data.get('transaction_ref') or '').strip()
        notes = str(request.data.get('notes') or '').strip()
        amount_input = request.data.get('amount')

        from decimal import Decimal
        updated_records = []
        for s_id in settlement_ids:
            try:
                settlement = Settlement.objects.get(id=s_id)
            except Settlement.DoesNotExist:
                continue

            current_paid = settlement.amount_paid or Decimal('0.00')
            total_due = settlement.amount

            if amount_input is not None and len(settlement_ids) == 1:
                # Custom part payment or full payment for single record
                pay_amt = Decimal(str(amount_input))
                new_paid = current_paid + pay_amt
                if new_paid >= total_due:
                    settlement.amount_paid = total_due
                    settlement.status = Settlement.Status.PROCESSED
                else:
                    settlement.amount_paid = new_paid
                    settlement.status = Settlement.Status.PARTIAL
            else:
                # Full settlement
                settlement.amount_paid = total_due
                settlement.status = Settlement.Status.PROCESSED

            settlement.payment_method = payment_method
            if transaction_ref:
                settlement.transaction_ref = transaction_ref
            if notes:
                settlement.notes = f"{settlement.notes}\n{notes}".strip() if settlement.notes else notes
            settlement.processed_at = timezone.now()
            settlement.save()
            updated_records.append(settlement)

        return Response({
            "message": f"Successfully recorded payment for {len(updated_records)} settlement(s).",
            "processed_count": len(updated_records),
            "settlements": SettlementSerializer(updated_records, many=True).data
        })

    def _serialize_wallet_tx(self, tx):
        return {
            "id": tx.id,
            "staff_id": tx.staff_id,
            "staff_name": tx.staff.get_full_name() or tx.staff.username,
            "staff_email": tx.staff.email,
            "tx_type": tx.tx_type,
            "amount": float(tx.amount),
            "balance_after": float(tx.balance_after),
            "order_id": tx.order_id,
            "payout_request_id": tx.payout_request_id,
            "payment_method": tx.payment_method,
            "transaction_ref": tx.transaction_ref,
            "note": tx.note,
            "created_by_name": (tx.created_by.get_full_name() or tx.created_by.username) if tx.created_by else "System",
            "created_at": tx.created_at.isoformat() if tx.created_at else None,
        }

    def _serialize_payout_req(self, pr):
        return {
            "id": pr.id,
            "staff_id": pr.staff_id,
            "staff_name": pr.staff.get_full_name() or pr.staff.username,
            "staff_email": pr.staff.email,
            "amount": float(pr.amount),
            "payment_method": pr.payment_method,
            "payout_details": pr.payout_details,
            "status": pr.status,
            "transaction_ref": pr.transaction_ref,
            "admin_note": pr.admin_note,
            "processed_by_name": (pr.processed_by.get_full_name() or pr.processed_by.username) if pr.processed_by else None,
            "created_at": pr.created_at.isoformat() if pr.created_at else None,
            "processed_at": pr.processed_at.isoformat() if pr.processed_at else None,
        }

    @action(detail=False, methods=['get'], permission_classes=[IsStaffOrAdmin], url_path='wallet-summary')
    def wallet_summary(self, request):
        from decimal import Decimal
        from .models import StaffPayoutRequest, StaffWalletTransaction
        from .services import get_staff_wallet_balance
        from apps.accounts.models import User

        # Ensure completed orders are credited before summarizing
        self.get_queryset()

        user = request.user
        role = getattr(user, 'role', None)
        is_admin = role == 'admin' or getattr(user, 'is_superuser', False)

        if is_admin and not request.query_params.get('mine'):
            staff_users = User.objects.filter(role=User.Role.STAFF).order_by('first_name', 'username')
            staff_balances = []
            for st_user in staff_users:
                credited, paid_out, available, pending_reqs = get_staff_wallet_balance(st_user)
                staff_balances.append({
                    "staff_id": st_user.id,
                    "staff_name": st_user.get_full_name() or st_user.username,
                    "staff_email": st_user.email,
                    "total_credited": float(credited),
                    "total_paid_out": float(paid_out),
                    "available_credit": float(available),
                    "pending_requests_amount": float(pending_reqs),
                    "max_requestable": float(max(Decimal('0.00'), available - pending_reqs)),
                })

            payout_reqs = StaffPayoutRequest.objects.select_related('staff', 'processed_by').all()
            txs = StaffWalletTransaction.objects.select_related('staff', 'created_by').all()[:250]
            return Response({
                "role": "admin",
                "staff_balances": staff_balances,
                "payout_requests": [self._serialize_payout_req(pr) for pr in payout_reqs],
                "transactions": [self._serialize_wallet_tx(tx) for tx in txs],
            })

        credited, paid_out, available, pending_reqs = get_staff_wallet_balance(user)
        max_req = max(Decimal('0.00'), available - pending_reqs)
        payout_reqs = StaffPayoutRequest.objects.filter(staff=user).select_related('staff', 'processed_by')
        txs = StaffWalletTransaction.objects.filter(staff=user).select_related('staff', 'created_by')[:200]
        return Response({
            "role": "staff",
            "total_credited": float(credited),
            "total_paid_out": float(paid_out),
            "available_credit": float(available),
            "pending_requests_amount": float(pending_reqs),
            "max_requestable": float(max_req),
            "payout_requests": [self._serialize_payout_req(pr) for pr in payout_reqs],
            "transactions": [self._serialize_wallet_tx(tx) for tx in txs],
        })

    @action(detail=False, methods=['post'], permission_classes=[IsStaffOrAdmin], url_path='request-payout')
    def request_payout(self, request):
        from decimal import Decimal
        from .models import StaffPayoutRequest
        from .services import get_staff_wallet_balance
        from apps.accounts.models import User
        from apps.custom_orders.services import create_notification

        try:
            amount = round(Decimal(str(request.data.get('amount', '0'))), 2)
        except Exception:
            return Response({"error": "Invalid payout amount."}, status=status.HTTP_400_BAD_REQUEST)

        if amount <= Decimal('0.00'):
            return Response({"error": "Payout amount must be greater than $0.00."}, status=status.HTTP_400_BAD_REQUEST)

        _, _, available, pending_reqs = get_staff_wallet_balance(request.user)
        max_req = max(Decimal('0.00'), available - pending_reqs)
        if amount > max_req:
            return Response(
                {"error": f"Requested amount (${amount:.2f}) exceeds your available requestable credit (${max_req:.2f})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payment_method = str(request.data.get('payment_method') or 'bank_transfer').strip()
        payout_details = str(request.data.get('payout_details') or '').strip()

        pr = StaffPayoutRequest.objects.create(
            staff=request.user,
            amount=amount,
            payment_method=payment_method,
            payout_details=payout_details,
            status=StaffPayoutRequest.Status.PENDING,
        )

        staff_label = request.user.get_full_name() or request.user.username
        for admin_user in User.objects.filter(role=User.Role.ADMIN):
            create_notification(
                recipient=admin_user,
                title=f"Staff Payout Request: ${amount:.2f}",
                body=f"{staff_label} requested a payout of ${amount:.2f} via {payment_method}.",
                notification_type="general",
            )

        return Response({
            "message": f"Payout request for ${amount:.2f} submitted to Studio Admin.",
            "payout_request": self._serialize_payout_req(pr),
        }, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], permission_classes=[IsAdmin], url_path=r'payout-requests/(?P<req_id>[^/.]+)/pay')
    def pay_payout_request(self, request, req_id=None):
        from decimal import Decimal
        from django.db import transaction as db_tx
        from .models import StaffPayoutRequest, StaffWalletTransaction
        from .services import get_staff_wallet_balance
        from apps.custom_orders.services import create_notification

        transaction_ref = str(request.data.get('transaction_ref') or '').strip()
        payment_method = str(request.data.get('payment_method') or '').strip()
        admin_note = str(request.data.get('admin_note') or '').strip()

        with db_tx.atomic():
            pr = StaffPayoutRequest.objects.select_for_update().filter(id=req_id).first()
            if not pr:
                return Response({"error": "Payout request not found."}, status=status.HTTP_404_NOT_FOUND)
            if pr.status != StaffPayoutRequest.Status.PENDING:
                return Response({"error": f"This payout request is already {pr.status}."}, status=status.HTTP_400_BAD_REQUEST)

            _, _, available, _ = get_staff_wallet_balance(pr.staff)
            if pr.amount > available:
                return Response(
                    {"error": f"Insufficient staff credit balance (${available:.2f}) for ${pr.amount:.2f} payout."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            method_used = payment_method or pr.payment_method or 'bank_transfer'
            pr.status = StaffPayoutRequest.Status.PAID
            pr.payment_method = method_used
            pr.transaction_ref = transaction_ref
            pr.admin_note = admin_note
            pr.processed_by = request.user
            pr.processed_at = timezone.now()
            pr.save()

            new_bal = max(Decimal('0.00'), available - pr.amount)
            tx = StaffWalletTransaction.objects.create(
                staff=pr.staff,
                tx_type=StaffWalletTransaction.TxType.PAYOUT,
                amount=pr.amount,
                balance_after=new_bal,
                payout_request=pr,
                payment_method=method_used,
                transaction_ref=transaction_ref,
                note=admin_note or f"Payout Request #{pr.id} paid by Admin",
                created_by=request.user,
            )

        create_notification(
            recipient=pr.staff,
            title=f"Payout Sent: ${pr.amount:.2f}",
            body=f"Admin paid your payout request of ${pr.amount:.2f} via {method_used}" + (f" (Ref: {transaction_ref})." if transaction_ref else "."),
            notification_type="general",
        )

        return Response({
            "message": f"Paid ${pr.amount:.2f} to {pr.staff.get_full_name() or pr.staff.username}.",
            "payout_request": self._serialize_payout_req(pr),
            "transaction": self._serialize_wallet_tx(tx),
        })

    @action(detail=False, methods=['post'], permission_classes=[IsAdmin], url_path=r'payout-requests/(?P<req_id>[^/.]+)/reject')
    def reject_payout_request(self, request, req_id=None):
        from .models import StaffPayoutRequest
        from apps.custom_orders.services import create_notification

        pr = StaffPayoutRequest.objects.filter(id=req_id).first()
        if not pr:
            return Response({"error": "Payout request not found."}, status=status.HTTP_404_NOT_FOUND)
        if pr.status != StaffPayoutRequest.Status.PENDING:
            return Response({"error": f"This payout request is already {pr.status}."}, status=status.HTTP_400_BAD_REQUEST)

        admin_note = str(request.data.get('admin_note') or '').strip()
        pr.status = StaffPayoutRequest.Status.REJECTED
        pr.admin_note = admin_note
        pr.processed_by = request.user
        pr.processed_at = timezone.now()
        pr.save()

        create_notification(
            recipient=pr.staff,
            title=f"Payout Request Declined (#{pr.id})",
            body=f"Your payout request of ${pr.amount:.2f} was declined." + (f" Reason: {admin_note}" if admin_note else ""),
            notification_type="general",
        )

        return Response({
            "message": f"Payout request #{pr.id} declined.",
            "payout_request": self._serialize_payout_req(pr),
        })


@api_view(['POST'])
@permission_classes([IsAdmin])
def admin_reset_financial_audit(request):
    """Admin-only endpoint to clear test purchases, payments, settlements, file edits, custom requests, and reset ledger for a clean public launch."""
    from .models import Purchase, Payment, Settlement, WalletCreditTransaction, ClientCreditAccount, ClientWallet
    from apps.custom_orders.models import Order, CustomRequest
    from apps.notifications.models import Notification
    from apps.file_edits.models import FileEditRequest
    from apps.catalog.models import Product
    from apps.staff_management.models import PlatformSettings

    keep_orders = bool(request.data.get('keep_orders', False))
    clear_clients = bool(request.data.get('clear_clients', True))
    clear_pending_approvals = bool(request.data.get('clear_pending_approvals', True))

    pur_count, _ = Purchase.objects.all().delete()
    pay_count, _ = Payment.objects.all().delete()
    settle_count, _ = Settlement.objects.all().delete()
    wallet_tx_count, _ = WalletCreditTransaction.objects.all().delete()

    fe_count, _ = FileEditRequest.objects.all().delete()

    ClientCreditAccount.objects.all().update(credit_limit=0, used_credit=0)
    ClientWallet.objects.all().update(balance=0)

    ord_count = 0
    req_count = 0
    if not keep_orders:
        ord_count, _ = Order.objects.all().delete()
        req_count, _ = CustomRequest.objects.all().delete()

    pending_approvals_count = 0
    if clear_pending_approvals:
        pending_approvals_count, _ = Product.objects.filter(status=Product.Status.PENDING).delete()

    client_count = 0
    if clear_clients:
        from apps.accounts.models import User
        client_count, _ = User.objects.filter(role=User.Role.CLIENT).delete()

    notif_count, _ = Notification.objects.all().delete()

    return Response({
        "success": True,
        "message": "Live server fresh start completed. Test transactions, file edits, custom requests, and demo clients cleared.",
        "cleared": {
            "purchases": pur_count,
            "payments": pay_count,
            "settlements": settle_count,
            "wallet_transactions": wallet_tx_count,
            "orders": ord_count,
            "custom_requests": req_count,
            "file_edits": fe_count,
            "pending_approvals": pending_approvals_count,
            "clients": client_count,
            "notifications": notif_count
        }
    })



