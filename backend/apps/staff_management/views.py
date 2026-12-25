from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User, StaffProfile
from apps.custom_orders.models import Order
from apps.custom_orders.serializers import OrderSerializer
from apps.core.permissions import IsAdmin, IsStaff, IsStaffOrAdmin, IsAdminOrStaffManager
from .models import PlatformSettings
from .serializers import (
    PlatformSettingsSerializer,
    StaffListSerializer,
    CreateStaffSerializer,
    UpdateStaffSerializer,
    StaffManagerListSerializer,
    CreateStaffManagerSerializer,
    UpdateStaffManagerSerializer,
)

class StaffViewSet(viewsets.ModelViewSet):
    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [IsAdminOrStaffManager()]
        if self.action in ['me_dashboard', 'performance']:
            return [IsStaffOrAdmin()]
        return [IsAdmin()]

    def get_queryset(self):
        return User.objects.filter(role=User.Role.STAFF).select_related('staff_profile').order_by('id')

    def get_serializer_class(self):
        if self.action == 'create':
            return CreateStaffSerializer
        elif self.action in ['update', 'partial_update']:
            return UpdateStaffSerializer
        return StaffListSerializer

    @action(detail=True, methods=['get'], permission_classes=[permissions.IsAuthenticated], url_path='performance')
    def performance(self, request, pk=None):
        staff_user = self.get_object()
        if request.user.role != 'admin' and request.user != staff_user:
            return Response({"error": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        completed_orders = Order.objects.filter(assigned_staff=staff_user, status=Order.Status.COMPLETED, is_deleted=False)
        active_orders = Order.objects.filter(assigned_staff=staff_user, status=Order.Status.WITH_DESIGNER, is_deleted=False)
        profile = getattr(staff_user, 'staff_profile', None)

        return Response({
            "staff_id": staff_user.id,
            "username": staff_user.username,
            "total_jobs_completed": completed_orders.count(),
            "current_active_jobs": active_orders.count(),
            "max_concurrent_jobs": profile.max_concurrent_jobs if profile else 2,
            "rating_average": str(profile.rating_average) if profile else "0.00",
            "specialty_tags": profile.specialty_tags if profile else ""
        })

    @action(detail=False, methods=['get'], permission_classes=[IsStaffOrAdmin], url_path='me/dashboard')
    def me_dashboard(self, request):
        user = request.user
        profile = getattr(user, 'staff_profile', None)

        all_staff_orders = Order.objects.filter(assigned_staff=user, is_deleted=False).prefetch_related('revision_requests', 'milestones')
        
        def is_order_finished(ord_obj):
            if ord_obj.status == Order.Status.COMPLETED:
                return True
            if ord_obj.status == Order.Status.CANCELLED:
                return False
            has_open_revisions = ord_obj.revision_requests.filter(
                status__in=['open', 'in_progress']
            ).exists() or ord_obj.status == Order.Status.REVISION_REQUESTED
            if ord_obj.quality_approved and not has_open_revisions:
                has_client_approved = ord_obj.milestones.filter(stage__icontains="Approved by Client").exists()
                if has_client_approved or ord_obj.status == Order.Status.PREVIEW_READY or ord_obj.balance_paid:
                    return True
            return False

        active_order_objs = [o for o in all_staff_orders if not is_order_finished(o) and o.status != Order.Status.CANCELLED]
        completed_order_objs = [o for o in all_staff_orders if is_order_finished(o)]
        completed_count = len(completed_order_objs)

        available_pool = Order.objects.filter(
            status=Order.Status.IN_DESIGN,
            assigned_staff__isnull=True,
            advance_paid=True,
            is_deleted=False
        ).count()

        # Compute dynamic average turnaround time in hours from completed orders
        turnaround_hours_list = []
        for cord in completed_order_objs:
            start = cord.assigned_at or cord.created_at
            end = cord.handed_over_at or (cord.deliverables.order_by('-uploaded_at').first().uploaded_at if cord.deliverables.exists() else None)
            if start and end and end > start:
                turnaround_hours_list.append((end - start).total_seconds() / 3600.0)
        
        avg_turnaround = round(sum(turnaround_hours_list) / len(turnaround_hours_list), 1) if turnaround_hours_list else 0.0

        # Compute real lifetime and current-month earnings in USD (Custom Settlements + Staff Storefront Sales)
        from apps.payments.models import Settlement, Purchase
        from django.utils import timezone as dj_tz
        now = dj_tz.now()

        from apps.catalog.pricing_service import get_usd_to_inr_rate
        live_inr_rate = get_usd_to_inr_rate()

        def _ord_usd(v, ord_ref=None):
            if v is None:
                return 0.0
            f = float(v)
            if f == 0:
                return 0.0
            curr = getattr(ord_ref, 'currency', None) if ord_ref else None
            if curr == 'USD' or f <= 500:
                return round(f, 2)
            rate = float(getattr(ord_ref, 'exchange_rate', None) or live_inr_rate) if ord_ref else live_inr_rate
            return round(f / rate, 2)

        lifetime_earnings_usd = 0.0
        monthly_earnings_usd = 0.0

        settlements_qs = Settlement.objects.filter(staff=user).select_related('order')
        settled_order_ids = set()
        for st in settlements_qs:
            if st.order_id:
                settled_order_ids.add(st.order_id)
            amt_usd = _ord_usd(st.amount, st.order)
            lifetime_earnings_usd += amt_usd
            ref_dt = st.processed_at or (st.order.handed_over_at if st.order else None) or (st.order.created_at if st.order else None)
            if ref_dt and ref_dt.year == now.year and ref_dt.month == now.month:
                monthly_earnings_usd += amt_usd

        for cord in completed_order_objs:
            if cord.id not in settled_order_ids:
                payout_raw = cord.staff_payout_price if cord.staff_payout_price is not None else cord.calculate_staff_payout()
                amt_usd = _ord_usd(payout_raw, cord)
                lifetime_earnings_usd += amt_usd
                ref_dt = cord.handed_over_at or cord.created_at
                if ref_dt and ref_dt.year == now.year and ref_dt.month == now.month:
                    monthly_earnings_usd += amt_usd

        staff_purchases = Purchase.objects.filter(
            status=Purchase.Status.PAID,
            product__uploaded_by=user
        ).select_related('product')
        for pur in staff_purchases:
            if pur.original_price_usd and float(pur.original_price_usd) > 0:
                gross_usd = float(pur.original_price_usd)
            else:
                p_paid = float(pur.price_paid or 0)
                p_curr = (pur.currency or 'USD').upper()
                p_rate = float(pur.exchange_rate or live_inr_rate)
                gross_usd = round(p_paid / p_rate, 2) if (p_curr == 'INR' or p_paid > 500) else p_paid
            comm_pct = float(pur.product.commission_rate if (pur.product and pur.product.commission_rate is not None) else 20.0)
            earned_usd = round(gross_usd * max(0.0, (100.0 - comm_pct) / 100.0), 2)
            lifetime_earnings_usd += earned_usd
            if pur.purchased_at and pur.purchased_at.year == now.year and pur.purchased_at.month == now.month:
                monthly_earnings_usd += earned_usd

        return Response({
            "user": StaffListSerializer(user, context={'request': request}).data,
            "active_jobs_count": len(active_order_objs),
            "max_concurrent_jobs": profile.max_concurrent_jobs if profile else 3,
            "available_pool_count": available_pool,
            "total_completed": completed_count,
            "avg_turnaround_hours": avg_turnaround,
            "lifetime_earnings_usd": round(lifetime_earnings_usd, 2),
            "monthly_earnings_usd": round(monthly_earnings_usd, 2),
            "active_orders": OrderSerializer(active_order_objs, many=True, context={'request': request}).data
        })


class StaffManagerViewSet(viewsets.ModelViewSet):
    """
    Admin-only CRUD for creating, activating/disabling, updating, and deleting Staff Manager accounts.
    """
    permission_classes = [IsAdmin]
    pagination_class = None

    def get_queryset(self):
        return User.objects.filter(role=User.Role.STAFF_MANAGER).order_by('-date_joined', '-id')

    def get_serializer_class(self):
        if self.action == 'create':
            return CreateStaffManagerSerializer
        elif self.action in ['update', 'partial_update']:
            return UpdateStaffManagerSerializer
        return StaffManagerListSerializer

    @action(detail=True, methods=['post'], permission_classes=[IsAdmin], url_path='toggle-active')
    def toggle_active(self, request, pk=None):
        manager = self.get_object()
        new_state = not bool(manager.is_active)
        manager.is_active = new_state
        manager.is_active_staff = new_state
        manager.save(update_fields=['is_active', 'is_active_staff'])
        return Response({
            "id": manager.id,
            "username": manager.username,
            "is_active": manager.is_active,
            "message": f"Staff Manager '{manager.username}' is now {'Active' if new_state else 'Disabled'}."
        })

    def destroy(self, request, *args, **kwargs):
        manager = self.get_object()
        username = manager.username
        manager.delete()
        return Response(
            {"message": f"Staff Manager '{username}' has been permanently deleted."},
            status=status.HTTP_200_OK
        )


from django.utils import timezone
from apps.core.email_service import (
    encrypt_credential,
    invalidate_email_cache,
    test_smtp_credentials,
    get_active_email_credentials
)


class PlatformSettingsView(APIView):
    def get_throttles(self):
        if self.request.method in permissions.SAFE_METHODS:
            return []
        return super().get_throttles()

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [permissions.AllowAny()]
        return [IsStaffOrAdmin()]


    def get(self, request):
        settings_obj = PlatformSettings.load()
        serializer = PlatformSettingsSerializer(settings_obj, context={'request': request})
        return Response(serializer.data)

    def patch(self, request):
        settings_obj = PlatformSettings.load()
        data = request.data.copy()

        has_email_update = 'smtp_email' in data or 'smtp_app_password' in data
        if has_email_update:
            # Sensitive credential management is strictly restricted to Admin role
            is_admin = (
                request.user and
                request.user.is_authenticated and
                (getattr(request.user, 'role', '') == 'admin' or request.user.is_superuser or request.user.is_staff)
            )
            if not is_admin:
                return Response(
                    {"error": "Only Super Administrators can configure studio email credentials."},
                    status=status.HTTP_403_FORBIDDEN
                )

            new_email = data.get('smtp_email')
            new_password = data.get('smtp_app_password')

            # Check if admin is requesting to clear/unset database credentials and fall back to .env
            if new_email == '' and new_password == '':
                settings_obj.smtp_email = ''
                settings_obj.smtp_app_password_encrypted = ''
                settings_obj.smtp_updated_by = request.user
                settings_obj.smtp_updated_at = timezone.now()
                settings_obj.save(update_fields=[
                    'smtp_email', 'smtp_app_password_encrypted', 'smtp_updated_by', 'smtp_updated_at'
                ])
                invalidate_email_cache()
            else:
                updated_fields = []
                if new_email is not None and new_email.strip():
                    settings_obj.smtp_email = new_email.strip()
                    updated_fields.append('smtp_email')

                if new_password is not None and new_password.strip():
                    settings_obj.smtp_app_password_encrypted = encrypt_credential(new_password.strip())
                    updated_fields.append('smtp_app_password_encrypted')

                if updated_fields:
                    settings_obj.smtp_updated_by = request.user
                    settings_obj.smtp_updated_at = timezone.now()
                    updated_fields.extend(['smtp_updated_by', 'smtp_updated_at'])
                    settings_obj.save(update_fields=updated_fields)
                    invalidate_email_cache()

        data.pop('smtp_app_password', None)
        serializer = PlatformSettingsSerializer(settings_obj, data=data, partial=True, context={'request': request})
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class PlatformSettingsEmailTestView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request):
        candidate_email = request.data.get('smtp_email', '').strip()
        candidate_password = request.data.get('smtp_app_password', '').strip()
        recipient = request.data.get('recipient', '').strip() or request.user.email

        # If fields are empty, test current active configuration (either DB or .env fallback)
        if not candidate_email or not candidate_password:
            active_email, active_pass = get_active_email_credentials()
            if not candidate_email:
                candidate_email = active_email
            if not candidate_password:
                candidate_password = active_pass

        if not candidate_email:
            return Response(
                {"success": False, "detail": "No sender email address provided or configured."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not candidate_password:
            return Response(
                {"success": False, "detail": "No app password provided or configured."},
                status=status.HTTP_400_BAD_REQUEST
            )

        success, detail = test_smtp_credentials(
            email=candidate_email,
            app_password=candidate_password,
            recipient=recipient
        )

        if success:
            return Response({"success": True, "detail": detail})
        else:
            return Response({"success": False, "detail": detail}, status=status.HTTP_400_BAD_REQUEST)

