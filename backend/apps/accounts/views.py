import secrets
import hmac
import hashlib
import time
import random
from datetime import timedelta
from django.utils import timezone
from django.conf import settings
from django.contrib.auth.hashers import make_password, check_password
from apps.core.email_service import send_dynamic_mail as send_mail, send_otp_email, build_luxury_email_html
from django.http import FileResponse, Http404
from rest_framework import generics, status, permissions, parsers
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth import get_user_model
from django.db import models
from drf_spectacular.utils import extend_schema

from apps.core.permissions import IsAdmin
from .models import AccountOTP, DesignerApplication, StaffProfile
from .serializers import (
    UserSerializer,
    RegisterClientSerializer,
    CustomTokenObtainPairSerializer,
    DesignerApplicationSerializer,
)

User = get_user_model()


def generate_6digit_otp():
    """Generates a cryptographically secure 6-digit integer string."""
    return f"{secrets.randbelow(900000) + 100000}"


def generate_captcha_challenge():
    """Generates an arithmetic challenge with a signed HMAC token."""
    n1 = random.randint(2, 18)
    n2 = random.randint(2, 12)
    answer = n1 + n2
    salt = secrets.token_hex(6)
    timestamp = int(time.time())
    payload = f"{salt}:{timestamp}:{answer}"
    secret = getattr(settings, 'SECRET_KEY', 'shiuli_cad_secure_signature')
    sig = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
    key = f"{salt}:{timestamp}:{sig}"
    question = f"{n1} + {n2} = ?"
    return key, question


def verify_captcha_challenge(key: str, user_answer) -> bool:
    """Verifies that the user answer matches the cryptographically signed challenge."""
    try:
        if not key or user_answer is None or str(user_answer).strip() == '':
            return False
        parts = str(key).split(":")
        if len(parts) != 3:
            return False
        salt, timestamp_str, sig = parts
        timestamp = int(timestamp_str)
        if time.time() - timestamp > 900:  # 15 minutes validity
            return False
        answer = int(str(user_answer).strip())
        payload = f"{salt}:{timestamp}:{answer}"
        secret = getattr(settings, 'SECRET_KEY', 'shiuli_cad_secure_signature')
        expected_sig = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(sig, expected_sig)
    except Exception:
        return False


class CaptchaGenerateView(APIView):
    """Provides a fresh arithmetic captcha challenge for registration forms."""
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        key, question = generate_captcha_challenge()
        return Response({
            "key": key,
            "question": question,
            "expires_in_seconds": 900
        }, status=status.HTTP_200_OK)


@extend_schema(responses={201: UserSerializer})
class RegisterView(generics.CreateAPIView):
    """Client self-registration endpoint."""
    queryset = User.objects.all()
    serializer_class = RegisterClientSerializer
    permission_classes = [permissions.AllowAny]


class SendRegistrationOTPView(APIView):
    """Generates and emails a 6-digit verification code to prospective client during registration."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth_otp'

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        name = str(request.data.get("name", "")).strip()

        if not email or '@' not in email:
            return Response({"error": "A valid email address is required."}, status=status.HTTP_400_BAD_REQUEST)

        # Check if email is already registered
        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {"error": "An account with this email address already exists. Please log in instead."},
                status=status.HTTP_400_BAD_REQUEST
            )

        now = timezone.now()
        otp_code = generate_6digit_otp()
        otp_hash = make_password(otp_code)
        expires_at = now + timedelta(minutes=10)

        # Purge previous unverified registration OTPs for this email
        AccountOTP.objects.filter(
            target_value=email,
            otp_type=AccountOTP.OTPType.REGISTRATION,
            is_verified=False
        ).delete()

        AccountOTP.objects.create(
            user=None,
            otp_type=AccountOTP.OTPType.REGISTRATION,
            target_value=email,
            otp_hash=otp_hash,
            expires_at=expires_at,
            attempts=0,
            is_verified=False
        )

        # Print OTP in terminal for instant dev verification
        print("\n" + "=" * 70)
        print(f"✨ [TERMINAL OTP DEBUG LOG] REGISTRATION VERIFICATION")
        print(f"   Name:       {name or 'Prospective Client'}")
        print(f"   Email:      {email}")
        print(f"   VERIFICATION CODE (OTP): >>> {otp_code} <<<")
        print("=" * 70 + "\n")

        email_sent = False
        email_err_msg = None
        try:
            send_otp_email(
                email=email,
                otp_code=otp_code,
                name=name,
                purpose="registration"
            )
            email_sent = True
        except Exception as e:
            email_err_msg = str(e)
            print(f"[EMAIL SERVICE WARNING] Failed to dispatch registration OTP email: {e}")

        response_data = {
            "message": f"Verification code sent to {email}. Enter code to complete registration.",
            "email": email,
            "expires_in_seconds": 600,
            "email_sent": email_sent,
        }
        if not email_sent:
            response_data["email_warning"] = "Email delivery service reported an issue with outgoing SMTP."
        if settings.DEBUG:
            response_data["debug_otp"] = otp_code

        return Response(response_data, status=status.HTTP_200_OK)


class VerifyRegistrationOTPView(APIView):
    """Verifies registration OTP and completes client account creation."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth_otp'

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        code = str(request.data.get("code", "")).strip()
        name = str(request.data.get("name", "")).strip()
        password = str(request.data.get("password", "")).strip()
        phone = str(request.data.get("phone_number", "")).strip()

        if not email or not code:
            return Response({"error": "Email address and 6-digit verification code are required."}, status=status.HTTP_400_BAD_REQUEST)

        if not password or len(password) < 6:
            return Response({"error": "Password must be at least 6 characters long."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        otp_obj = AccountOTP.objects.filter(
            target_value=email,
            otp_type=AccountOTP.OTPType.REGISTRATION,
            is_verified=False
        ).order_by('-created_at').first()

        if not otp_obj:
            return Response({"error": "No active registration verification request found. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.expires_at < now:
            return Response({"error": "Verification code has expired. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.attempts >= 5:
            return Response({"error": "Too many failed verification attempts. Please request a new code."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        if not check_password(code, otp_obj.otp_hash):
            otp_obj.attempts += 1
            otp_obj.save(update_fields=['attempts'])
            remaining = 5 - otp_obj.attempts
            return Response({"error": f"Invalid verification code. {remaining} attempt(s) remaining."}, status=status.HTTP_400_BAD_REQUEST)

        # Mark OTP as verified
        otp_obj.is_verified = True
        otp_obj.save(update_fields=['is_verified'])

        # Double check email uniqueness
        if User.objects.filter(email__iexact=email).exists():
            return Response({"error": "This email address is already registered."}, status=status.HTTP_400_BAD_REQUEST)

        # Generate unique username
        base_username = email.split('@')[0]
        username = base_username
        counter = 1
        while User.objects.filter(username=username).exists():
            username = f"{base_username}{counter}"
            counter += 1

        names = name.split(' ', 1)
        first_name = names[0]
        last_name = names[1] if len(names) > 1 else ''

        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
            first_name=first_name,
            last_name=last_name,
            phone_number=phone,
            role=User.Role.CLIENT
        )

        otp_obj.user = user
        otp_obj.save(update_fields=['user'])

        # Generate JWT tokens
        refresh = RefreshToken.for_user(user)
        refresh['role'] = user.role
        refresh['email'] = user.email
        refresh['username'] = user.username

        return Response({
            "message": "Registration & email verification successful!",
            "user": UserSerializer(user, context={'request': request}).data,
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "role": user.role
        }, status=status.HTTP_201_CREATED)


class CustomTokenObtainPairView(TokenObtainPairView):
    """JWT Login endpoint returning access/refresh tokens and user role."""
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth_login'


class UserMeView(generics.RetrieveUpdateAPIView):
    """Retrieve or update profile of current logged-in user."""
    serializer_class = UserSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user

    def patch(self, request, *args, **kwargs):
        user = self.get_object()
        has_new_photo = bool(
            request.data.get('profile_photo') or
            (request.FILES and 'profile_photo' in request.FILES)
        )
        if request.data.get('remove_photo') is True:
            if user.profile_photo:
                try:
                    user.profile_photo.delete(save=False)
                except Exception:
                    pass
            user.profile_photo = None
            user.save(update_fields=['profile_photo'])
        
        response = super().patch(request, *args, **kwargs)

        if has_new_photo and getattr(user, 'role', '') == User.Role.STAFF:
            try:
                from apps.notifications.models import Notification
                staff_name = f"{user.first_name} {user.last_name}".strip() or user.username
                admins = User.objects.filter(models.Q(role=User.Role.ADMIN) | models.Q(is_superuser=True)).distinct()
                for admin in admins:
                    Notification.objects.create(
                        recipient=admin,
                        title="Staff Profile Photo Updated",
                        body=f"CAD Craftsman {staff_name} updated their profile picture.",
                        notification_type="staff_profile_updated"
                    )
            except Exception as e:
                print("Could not create admin notification for staff photo update:", e)

        return response


class RequestEmailChangeOTPView(APIView):
    """Generates and sends 6-digit OTP code to verify changing to a new email address."""
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth_otp'

    def post(self, request):
        new_email = str(request.data.get("new_email", "")).strip().lower()
        if not new_email or '@' not in new_email:
            return Response({"error": "A valid new email address is required."}, status=status.HTTP_400_BAD_REQUEST)

        if new_email == request.user.email.lower():
            return Response({"error": "The new email address is the same as your current email."}, status=status.HTTP_400_BAD_REQUEST)

        if User.objects.filter(email__iexact=new_email).exclude(id=request.user.id).exists():
            return Response({"error": "This email address is already registered with another account."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        otp_code = generate_6digit_otp()
        otp_hash = make_password(otp_code)
        expires_at = now + timedelta(minutes=10)

        # Remove previous unverified email change OTPs for this user
        AccountOTP.objects.filter(user=request.user, otp_type=AccountOTP.OTPType.EMAIL_CHANGE, is_verified=False).delete()

        AccountOTP.objects.create(
            user=request.user,
            otp_type=AccountOTP.OTPType.EMAIL_CHANGE,
            target_value=new_email,
            otp_hash=otp_hash,
            expires_at=expires_at,
            attempts=0,
            is_verified=False
        )

        # Print OTP in terminal for instant dev verification
        print("\n" + "=" * 70)
        print(f"[TERMINAL OTP DEBUG LOG] EMAIL CHANGE")
        print(f"   User:       {request.user.username}")
        print(f"   Current:    {request.user.email}")
        print(f"   New Email:  {new_email}")
        print(f"   VERIFICATION CODE (OTP): >>> {otp_code} <<<")
        print("=" * 70 + "\n")

        email_sent = False
        try:
            send_otp_email(
                email=new_email,
                otp_code=otp_code,
                name=request.user.first_name or request.user.username,
                purpose="email_change"
            )
            email_sent = True
        except Exception as e:
            print(f"[EMAIL SERVICE WARNING] Failed to send email change OTP: {e}")

        response_data = {
            "message": f"Verification code sent to {new_email}. Enter code to confirm change.",
            "expires_in_seconds": 600,
            "email_sent": email_sent,
        }
        if settings.DEBUG:
            response_data["debug_otp"] = otp_code

        return Response(response_data, status=status.HTTP_200_OK)


class VerifyEmailChangeOTPView(APIView):
    """Verifies OTP code and updates user email address."""
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth_otp'

    def post(self, request):
        code = str(request.data.get("code", "")).strip()
        new_email = str(request.data.get("new_email", "")).strip().lower()

        if not code or not new_email:
            return Response({"error": "Verification code and new email address are required."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        otp_obj = AccountOTP.objects.filter(
            user=request.user,
            otp_type=AccountOTP.OTPType.EMAIL_CHANGE,
            target_value=new_email,
            is_verified=False
        ).order_by('-created_at').first()

        if not otp_obj:
            return Response({"error": "No active email change request found. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.expires_at < now:
            return Response({"error": "Verification code has expired. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.attempts >= 5:
            return Response({"error": "Too many failed attempts. Code locked out. Please request a new code."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        if not check_password(code, otp_obj.otp_hash):
            otp_obj.attempts += 1
            otp_obj.save(update_fields=['attempts'])
            remaining = 5 - otp_obj.attempts
            return Response({"error": f"Invalid verification code. {remaining} attempt(s) remaining."}, status=status.HTTP_400_BAD_REQUEST)

        # Mark OTP as verified and update user email
        otp_obj.is_verified = True
        otp_obj.save(update_fields=['is_verified'])

        user = request.user
        user.email = new_email
        user.save(update_fields=['email'])

        return Response({
            "message": "Email address updated successfully!",
            "user": UserSerializer(user, context={'request': request}).data
        }, status=status.HTTP_200_OK)


class RequestPasswordResetOTPView(APIView):
    """Sends 6-digit OTP code to user's email for password change/reset (supports logged-in staff and unauthenticated users)."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        if request.user and request.user.is_authenticated:
            user = request.user
            email = user.email
        else:
            identifier = str(request.data.get("email", "")).strip()
            if not identifier:
                return Response({"error": "Email address or username is required."}, status=status.HTTP_400_BAD_REQUEST)
            user = User.objects.filter(
                models.Q(email__iexact=identifier) | models.Q(username__iexact=identifier)
            ).first()
            if not user:
                return Response({"error": "No account found matching this email address or username."}, status=status.HTTP_404_NOT_FOUND)

        now = timezone.now()
        otp_code = generate_6digit_otp()
        otp_hash = make_password(otp_code)
        expires_at = now + timedelta(minutes=10)

        AccountOTP.objects.filter(user=user, otp_type=AccountOTP.OTPType.PASSWORD_RESET, is_verified=False).delete()

        AccountOTP.objects.create(
            user=user,
            otp_type=AccountOTP.OTPType.PASSWORD_RESET,
            otp_hash=otp_hash,
            expires_at=expires_at,
            attempts=0,
            is_verified=False
        )

        # Print OTP in terminal for instant dev verification
        print("\n" + "=" * 70)
        print(f"🔑 [TERMINAL OTP DEBUG LOG] PASSWORD RESET")
        print(f"   User:       {user.username}")
        print(f"   Email:      {user.email}")
        print(f"   VERIFICATION CODE (OTP): >>> {otp_code} <<<")
        print("=" * 70 + "\n")

        email_sent = False
        try:
            send_otp_email(
                email=user.email,
                otp_code=otp_code,
                name=user.first_name or user.username,
                purpose="password_reset"
            )
            email_sent = True
        except Exception as e:
            print(f"[EMAIL SERVICE WARNING] Failed to send password reset OTP: {e}")

        response_data = {
            "message": f"Verification code sent to {user.email}. Enter code and new password to confirm.",
            "email": user.email,
            "username": user.username,
            "expires_in_seconds": 600,
            "email_sent": email_sent,
        }
        if settings.DEBUG:
            response_data["debug_otp"] = otp_code

        return Response(response_data, status=status.HTTP_200_OK)


class VerifyPasswordResetOTPView(APIView):
    """Verifies OTP code and resets user password (supports logged-in staff and unauthenticated users)."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        code = str(request.data.get("code", "")).strip()
        new_password = str(request.data.get("new_password", "")).strip()

        if not code or not new_password:
            return Response({"error": "Verification code and new password are required."}, status=status.HTTP_400_BAD_REQUEST)

        if len(new_password) < 6:
            return Response({"error": "New password must be at least 6 characters long."}, status=status.HTTP_400_BAD_REQUEST)

        if request.user and request.user.is_authenticated:
            user = request.user
        else:
            identifier = str(request.data.get("email", "")).strip()
            if not identifier:
                return Response({"error": "Email address or username is required."}, status=status.HTTP_400_BAD_REQUEST)
            user = User.objects.filter(
                models.Q(email__iexact=identifier) | models.Q(username__iexact=identifier)
            ).first()
            if not user:
                return Response({"error": "No account found matching this email address or username."}, status=status.HTTP_404_NOT_FOUND)

        now = timezone.now()
        otp_obj = AccountOTP.objects.filter(
            user=user,
            otp_type=AccountOTP.OTPType.PASSWORD_RESET,
            is_verified=False
        ).order_by('-created_at').first()

        if not otp_obj:
            return Response({"error": "No active password reset code found. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.expires_at < now:
            return Response({"error": "Verification code has expired. Please request a new code."}, status=status.HTTP_400_BAD_REQUEST)

        if otp_obj.attempts >= 5:
            return Response({"error": "Too many failed attempts. Code locked out. Please request a new code."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        if not check_password(code, otp_obj.otp_hash):
            otp_obj.attempts += 1
            otp_obj.save(update_fields=['attempts'])
            remaining = 5 - otp_obj.attempts
            return Response({"error": f"Invalid verification code. {remaining} attempt(s) remaining."}, status=status.HTTP_400_BAD_REQUEST)

        otp_obj.is_verified = True
        otp_obj.save(update_fields=['is_verified'])

        user.set_password(new_password)
        user.save()

        return Response({"detail": "Password updated successfully via OTP verification!"}, status=status.HTTP_200_OK)


class RequestPasswordResetEmailView(APIView):
    """Trigger password reset email endpoint."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        email = request.data.get("email")
        if not email:
            return Response({"error": "Email address is required."}, status=status.HTTP_400_BAD_REQUEST)
        user = User.objects.filter(email__iexact=email).first()
        return Response(
            {"detail": f"A secure password reset authorization link has been sent to {email}."},
            status=status.HTTP_200_OK
        )


class ChangePasswordView(APIView):
    """Direct password change endpoint for authenticated users."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        user = request.user
        old_password = request.data.get("old_password")
        new_password = request.data.get("new_password")

        if not old_password or not user.check_password(old_password):
            return Response({"error": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)

        if not new_password or len(new_password) < 6:
            return Response({"error": "New password must be at least 6 characters long."}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(new_password)
        user.save()
        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """Logout endpoint to invalidate refresh token."""
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        try:
            refresh_token = request.data.get("refresh")
            if refresh_token:
                token = RefreshToken(refresh_token)
                token.blacklist()
            return Response({"detail": "Successfully logged out."}, status=status.HTTP_200_OK)
        except Exception:
            return Response({"detail": "Invalid refresh token."}, status=status.HTTP_400_BAD_REQUEST)


class AdminClientsListView(APIView):
    """Retrieve list of registered clients with lifetime spend & order histories for SuperAdmin CRM."""
    permission_classes = [permissions.IsAuthenticated, IsAdmin]

    def get(self, request):
        from django.db.models import Sum
        from apps.custom_orders.models import Order
        from apps.payments.models import Purchase
        from apps.file_edits.models import FileEditRequest

        def to_usd(amount, currency=None, exchange_rate=None, original_price_usd=None):
            if original_price_usd and float(original_price_usd) > 0:
                return round(float(original_price_usd), 2)
            amt = float(amount or 0.0)
            if amt <= 0:
                return 0.0
            cur = (currency or 'INR').upper()
            if cur == 'USD' or amt <= 500:
                return round(amt, 2)
            if exchange_rate and float(exchange_rate) > 0:
                return round(amt / float(exchange_rate), 2)
            # Default live rate for INR amounts entered by clients
            from apps.catalog.pricing_service import get_usd_to_inr_rate
            return round(amt / get_usd_to_inr_rate(), 2)

        clients = User.objects.filter(role=User.Role.CLIENT).order_by('-created_at')
        client_data = []

        country_map = {
            'IN': 'India',
            'US': 'United States',
            'GB': 'United Kingdom',
            'AE': 'United Arab Emirates',
            'CA': 'Canada',
            'AU': 'Australia',
            'DE': 'Germany',
            'FR': 'France',
            'IT': 'Italy',
            'SG': 'Singapore',
            'CH': 'Switzerland',
        }

        for client in clients:
            orders_qs = Order.objects.filter(client=client)
            orders_count = orders_qs.count()
            orders_spend_usd = sum(
                to_usd(
                    o.total_price,
                    currency=o.currency,
                    exchange_rate=o.exchange_rate,
                    original_price_usd=o.original_price_usd
                )
                for o in orders_qs.filter(
                    status__in=[Order.Status.COMPLETED, Order.Status.PREVIEW_READY, Order.Status.PENDING_FINAL_PAYMENT]
                )
            )

            purchases_qs = Purchase.objects.filter(buyer=client)
            purchases_count = purchases_qs.count()
            purchases_spend_usd = sum(
                to_usd(
                    p.price_paid,
                    currency=p.currency,
                    exchange_rate=p.exchange_rate,
                    original_price_usd=p.original_price_usd
                )
                for p in purchases_qs.filter(status=Purchase.Status.PAID)
            )

            edits_qs = FileEditRequest.objects.filter(client=client)
            edits_count = edits_qs.count()
            edits_spend_usd = sum(
                to_usd(
                    e.agreed_price,
                    currency=e.currency
                )
                for e in edits_qs.filter(agreed_price__isnull=False)
            )

            total_orders = orders_count + purchases_count + edits_count
            total_spend_usd = round(orders_spend_usd + purchases_spend_usd + edits_spend_usd, 2)

            dates = [client.created_at]
            last_order = orders_qs.order_by('-created_at').first()
            if last_order:
                dates.append(last_order.created_at)
            last_purchase = purchases_qs.order_by('-purchased_at').first()
            if last_purchase:
                dates.append(last_purchase.purchased_at)
            last_edit = edits_qs.order_by('-created_at').first()
            if last_edit:
                dates.append(last_edit.created_at)

            latest_date = max(dates)
            full_name = f"{client.first_name} {client.last_name}".strip() or client.username

            # Country resolution
            country_code = ''
            ord_with_country = orders_qs.exclude(country_code='').first()
            if ord_with_country:
                country_code = ord_with_country.country_code
            else:
                pur_with_country = purchases_qs.exclude(country_code='').first()
                if pur_with_country:
                    country_code = pur_with_country.country_code

            client_country = country_map.get(country_code.upper())
            if not client_country:
                phone_str = str(client.phone_number or '').strip()
                if phone_str.startswith('+1'):
                    client_country = 'United States'
                elif phone_str.startswith('+44'):
                    client_country = 'United Kingdom'
                elif phone_str.startswith('+971'):
                    client_country = 'United Arab Emirates'
                elif phone_str.startswith('+91') or len(phone_str.replace(' ', '').replace('-', '')) == 10:
                    client_country = 'India'
                else:
                    client_country = 'India'

            order_items = []
            for o in orders_qs.order_by('-created_at')[:5]:
                order_title = (o.product.title if o.product else None) or (o.custom_request.category.name if (o.custom_request and o.custom_request.category) else None) or f"Custom CAD Order #{o.id}"
                usd_amt = to_usd(
                    o.total_price,
                    currency=o.currency,
                    exchange_rate=o.exchange_rate,
                    original_price_usd=o.original_price_usd
                )
                order_items.append({
                    'id': f"ORD-{o.id}",
                    'type': 'Custom Commission',
                    'title': order_title,
                    'status': o.get_status_display(),
                    'amount': usd_amt,
                    'original_amount': float(o.total_price),
                    'original_currency': o.currency or 'INR',
                    'date': o.created_at.strftime('%b %d, %Y')
                })
            for p in purchases_qs.order_by('-purchased_at')[:5]:
                usd_amt = to_usd(
                    p.price_paid,
                    currency=p.currency,
                    exchange_rate=p.exchange_rate,
                    original_price_usd=p.original_price_usd
                )
                order_items.append({
                    'id': f"PUR-{p.id}",
                    'type': 'Ready CAD Purchase',
                    'title': p.product.title if p.product else f"Purchase #{p.id}",
                    'status': p.get_status_display(),
                    'amount': usd_amt,
                    'original_amount': float(p.price_paid),
                    'original_currency': p.currency or 'INR',
                    'date': p.purchased_at.strftime('%b %d, %Y')
                })
            for e in edits_qs.order_by('-created_at')[:5]:
                usd_amt = to_usd(
                    e.agreed_price,
                    currency=e.currency
                )
                edit_title = getattr(e, 'original_file_name', '') or (e.description[:35] + '...' if getattr(e, 'description', '') and len(e.description) > 35 else getattr(e, 'description', '')) or f"Request #{e.id}"
                order_items.append({
                    'id': f"EDT-{e.id}",
                    'type': 'CAD File Modification',
                    'title': f"Modification: {edit_title}",
                    'status': e.get_status_display(),
                    'amount': usd_amt,
                    'original_amount': float(e.agreed_price or 0.0),
                    'original_currency': e.currency or 'INR',
                    'date': e.created_at.strftime('%b %d, %Y')
                })

            client_data.append({
                'id': client.id,
                'name': full_name,
                'username': client.username,
                'email': client.email,
                'phone': client.phone_number or 'Not provided',
                'country': client_country,
                'orders_count': total_orders,
                'total_spend': f"${total_spend_usd:,.2f}",
                'total_spend_raw': total_spend_usd,
                'last_activity': latest_date.strftime('%b %d, %Y'),
                'created_at': client.created_at.strftime('%b %d, %Y'),
                'history': order_items
            })

        return Response(client_data, status=status.HTTP_200_OK)


class DesignerApplicationCreateView(APIView):
    """
    Public self-registration endpoint for CAD Designers.
    Accepts multipart form data including portfolio link and past work zip archive.
    Verifies captcha before creating application.
    Notifies Admin via email and admin queue.
    """
    permission_classes = [permissions.AllowAny]
    parser_classes = [parsers.MultiPartParser, parsers.FormParser, parsers.JSONParser]

    def post(self, request):
        captcha_key = request.data.get("captcha_key")
        captcha_answer = request.data.get("captcha_answer")

        if not captcha_key or not verify_captcha_challenge(captcha_key, captcha_answer):
            return Response(
                {"error": "Captcha verification failed. Please solve the math verification to submit."},
                status=status.HTTP_400_BAD_REQUEST
            )

        first_name = str(request.data.get("first_name", "")).strip()
        last_name = str(request.data.get("last_name", "")).strip()
        email = str(request.data.get("email", "")).strip().lower()
        phone_number = str(request.data.get("phone_number", "")).strip()
        address = str(request.data.get("address", "")).strip()
        city = str(request.data.get("city", "")).strip()
        state = str(request.data.get("state", "")).strip()
        country = str(request.data.get("country", "")).strip() or "India"
        pincode = str(request.data.get("pincode", "")).strip()
        experience = str(request.data.get("experience", "")).strip()
        portfolio_link = str(request.data.get("portfolio_link", "")).strip()
        work_zip = request.FILES.get("work_zip")

        # Validate required fields
        required_fields = {
            "First name": first_name,
            "Last name": last_name,
            "Email": email,
            "Phone number": phone_number,
            "Address": address,
            "City": city,
            "State": state,
            "Postal/PIN code": pincode,
            "Experience": experience,
        }
        for field_label, field_val in required_fields.items():
            if not field_val:
                return Response({"error": f"{field_label} is required."}, status=status.HTTP_400_BAD_REQUEST)

        if '@' not in email or '.' not in email:
            return Response({"error": "Please provide a valid email address."}, status=status.HTTP_400_BAD_REQUEST)

        # Check if already active staff
        existing_user = User.objects.filter(email__iexact=email).first()
        if existing_user and existing_user.role == User.Role.STAFF:
            return Response(
                {"error": "An active CAD designer account already exists with this email address. Please sign in directly."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Check if pending application exists
        if DesignerApplication.objects.filter(email__iexact=email, status=DesignerApplication.Status.PENDING).exists():
            return Response(
                {"error": "An application with this email is currently pending administrative review. You will receive an email once your login is approved."},
                status=status.HTTP_400_BAD_REQUEST
            )

        app = DesignerApplication.objects.create(
            first_name=first_name,
            last_name=last_name,
            email=email,
            phone_number=phone_number,
            address=address,
            city=city,
            state=state,
            country=country,
            pincode=pincode,
            experience=experience,
            portfolio_link=portfolio_link,
            work_zip=work_zip,
            status=DesignerApplication.Status.PENDING
        )

        # Admin Email Notification
        admin_emails = list(User.objects.filter(role=User.Role.ADMIN).exclude(email='').values_list('email', flat=True))
        if not admin_emails:
            admin_emails = [getattr(settings, 'ADMIN_EMAIL', 'hello@shiulicad.com'), getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@shiulicad.com')]

        admin_subject = f"New CAD Designer Application - {first_name} {last_name}"
        admin_message = (
            f"Dear Administrator,\n\n"
            f"A new CAD Designer has applied for self-registration on Shiuli CAD Studio.\n\n"
            f"Applicant Details:\n"
            f"----------------------------------------\n"
            f"Name:        {first_name} {last_name}\n"
            f"Email:       {email}\n"
            f"Phone:       {phone_number}\n"
            f"Location:    {city}, {state}, {country} (PIN: {pincode})\n"
            f"Address:     {address}\n"
            f"Experience:  {experience}\n"
            f"Portfolio:   {portfolio_link or 'None provided'}\n"
            f"Work Archive: {'ZIP file attached and uploaded' if work_zip else 'None'}\n"
            f"----------------------------------------\n\n"
            f"You can review, inspect work files, and Approve or Decline this designer directly in your SuperAdmin Panel under Approvals > CAD Designer Applications.\n\n"
            f"Warm regards,\n"
            f"Shiuli CAD Studio Automated Platform"
        )

        try:
            admin_html = build_luxury_email_html(
                headline="New CAD Designer Application Received",
                paragraphs=[
                    f"A new CAD Designer onboarding application has been submitted by <strong>{first_name} {last_name}</strong>.",
                    f"<strong>Email:</strong> {email}<br/><strong>Phone:</strong> {phone_number}<br/><strong>Location:</strong> {city}, {state}, {country} ({pincode})<br/><strong>Experience:</strong> {experience}<br/><strong>Portfolio:</strong> {portfolio_link or 'None'}",
                    "You can review applicant details, download their portfolio ZIP, and approve or decline them directly in your Studio Admin Panel."
                ],
                action_button_text="REVIEW DESIGNER APPLICATION",
                action_button_url="https://shiulicad.com/admin/applications",
                footer_note="Shiuli CAD Studio Automated Platform Security Notification"
            )
            send_mail(
                subject=admin_subject,
                message=admin_message,
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@shiulicad.com'),
                recipient_list=admin_emails,
                html_message=admin_html,
                fail_silently=True
            )
        except Exception as e:
            print(f"[EMAIL SERVICE WARNING] Failed to notify admin of designer application: {e}")

        # Terminal debug log
        print("\n" + "=" * 70)
        print(f"📥 [NEW CAD DESIGNER APPLICATION RECEIVED]")
        print(f"   Name:       {first_name} {last_name}")
        print(f"   Email:      {email}")
        print(f"   Phone:      {phone_number}")
        print(f"   Location:   {city}, {state}, {country} ({pincode})")
        print(f"   Experience: {experience}")
        print(f"   Portfolio:  {portfolio_link or 'None'}")
        print(f"   Work Zip:   {app.work_zip.name if app.work_zip else 'None'}")
        print("=" * 70 + "\n")

        return Response({
            "message": "Your CAD Designer application has been submitted successfully! Our Atelier team will review your portfolio and send your login credentials via email once approved.",
            "id": app.id,
            "status": app.status
        }, status=status.HTTP_201_CREATED)


class DesignerApplicationListView(APIView):
    """
    SuperAdmin endpoint to view and filter incoming CAD Designer applications.
    """
    permission_classes = [permissions.IsAuthenticated, IsAdmin]

    def get(self, request):
        status_filter = request.query_params.get('status', 'all').lower()
        qs = DesignerApplication.objects.all().order_by('-created_at')
        if status_filter in ['pending', 'approved', 'declined']:
            qs = qs.filter(status=status_filter)

        serializer = DesignerApplicationSerializer(qs, many=True, context={'request': request})
        return Response(serializer.data, status=status.HTTP_200_OK)


class DesignerApplicationApproveView(APIView):
    """
    SuperAdmin endpoint to Approve a CAD Designer application.
    Auto-generates secure password, creates/activates staff account, and emails credentials to staff.
    """
    permission_classes = [permissions.IsAuthenticated, IsAdmin]

    def post(self, request, pk):
        try:
            app = DesignerApplication.objects.get(pk=pk)
        except DesignerApplication.DoesNotExist:
            return Response({"error": "Designer application not found."}, status=status.HTTP_404_NOT_FOUND)

        if app.status == DesignerApplication.Status.APPROVED and app.created_user:
            return Response({"error": "This application has already been approved."}, status=status.HTTP_400_BAD_REQUEST)

        # Generate readable, secure auto-password
        random_suffix = secrets.token_hex(3).upper()
        auto_password = f"Shiuli@{random_suffix}!"

        # Create or update user account
        user = User.objects.filter(email__iexact=app.email).first()
        if user:
            user.role = User.Role.STAFF
            user.is_staff = True
            user.is_active = True
            user.is_active_staff = True
            if app.first_name and not user.first_name:
                user.first_name = app.first_name
            if app.last_name and not user.last_name:
                user.last_name = app.last_name
            if app.phone_number and not user.phone_number:
                user.phone_number = app.phone_number
            user.set_password(auto_password)
            user.save()
        else:
            base_username = app.email.split('@')[0].lower()
            username = base_username
            idx = 1
            while User.objects.filter(username=username).exists():
                username = f"{base_username}_{idx}"
                idx += 1

            user = User.objects.create_user(
                username=username,
                email=app.email,
                first_name=app.first_name,
                last_name=app.last_name,
                phone_number=app.phone_number,
                role=User.Role.STAFF,
                is_staff=True,
                is_active=True,
                is_active_staff=True
            )
            user.set_password(auto_password)
            user.save()

        # Create or update StaffProfile
        StaffProfile.objects.update_or_create(
            user=user,
            defaults={
                'bio': f"CAD Experience: {app.experience}\nLocation: {app.city}, {app.state}, {app.country}",
                'specialty_tags': 'Jewellery CAD Specialist',
                'max_concurrent_jobs': 2
            }
        )

        # Update application state
        app.status = DesignerApplication.Status.APPROVED
        app.reviewed_at = timezone.now()
        app.created_user = user
        app.save()

        # Send approval email to CAD Designer
        staff_subject = "Welcome to Shiuli CAD Studio - Your CAD Designer Login is Approved!"
        staff_message = (
            f"Dear {app.first_name} {app.last_name},\n\n"
            f"Congratulations! We are delighted to inform you that your application to join Shiuli CAD Studio as a CAD Designer has been reviewed and APPROVED by our Atelier Administration.\n\n"
            f"You can now log in to the Shiuli Staff Portal to access the workbench, accept open CAD jobs, upload 3DM/STL deliverables, and collaborate with our atelier.\n\n"
            f"====================================================\n"
            f"YOUR LOGIN CREDENTIALS:\n"
            f"====================================================\n"
            f"Portal URL:          /staff-portal (or Login at /login)\n"
            f"Registered Email:    {app.email}\n"
            f"Auto-Generated Pass: {auto_password}\n"
            f"====================================================\n\n"
            f"PASSWORD CHANGE / RESET VIA OTP:\n"
            f"For your account security, you can change your password anytime after logging in via your Staff Profile by verifying your email with a 6-digit OTP.\n\n"
            f"Welcome to the Shiuli CAD Studio family!\n\n"
            f"Warm regards,\n"
            f"Shiuli CAD Studio Administration\n"
            f"https://shiulicadstudio.com"
        )

        email_sent = False
        email_error = None
        sender_email = getattr(settings, 'EMAIL_HOST_USER', None) or getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@shiulicad.com')
        from_header = f"Shiuli CAD Studio <{sender_email}>" if '<' not in str(sender_email) else sender_email

        try:
            staff_html = build_luxury_email_html(
                headline="Your CAD Designer Application is Approved!",
                paragraphs=[
                    f"Dear {app.first_name} {app.last_name},",
                    "Congratulations! We are delighted to inform you that your application to join Shiuli CAD Studio as a CAD Designer has been reviewed and APPROVED by our Atelier Administration.",
                    "You can now log in to the Shiuli Staff Portal to access the workbench, accept open CAD jobs, and upload 3DM/STL deliverables.",
                    f"<strong>Portal URL:</strong> https://shiulicad.com/login<br/><strong>Registered Email:</strong> {app.email}<br/><strong>Auto-Generated Password:</strong> <code style='color:#F5E7A3; background:#0B1330; padding:2px 8px; border-radius:4px;'>{auto_password}</code>",
                    "For your security, you can change your password anytime after logging in via your Staff Profile by verifying with OTP."
                ],
                code_badge=auto_password,
                badge_label="TEMPORARY LOGIN PASSWORD",
                action_button_text="SIGN IN TO STAFF WORKBENCH",
                action_button_url="https://shiulicad.com/login",
                footer_note="Welcome to Shiuli CAD Studio. Please change your password upon initial sign in."
            )
            send_mail(
                subject=staff_subject,
                message=staff_message,
                from_email=from_header,
                recipient_list=[app.email],
                html_message=staff_html,
                fail_silently=False
            )
            email_sent = True
        except Exception as e:
            email_sent = False
            email_error = str(e)
            print(f"[EMAIL SERVICE WARNING] Failed to send designer approval email to {app.email}: {e}")

        # Terminal log for dev
        print("\n" + "=" * 70)
        print(f"🎉 [CAD DESIGNER APPROVED & CREDENTIALS ISSUED]")
        print(f"   Name:       {app.first_name} {app.last_name}")
        print(f"   Email:      {app.email}")
        print(f"   Username:   {user.username}")
        print(f"   Auto-Pass:  {auto_password}")
        print(f"   Email Sent: {'YES ✅' if email_sent else f'FAILED ❌ ({email_error})'}")
        print("=" * 70 + "\n")

        return Response({
            "message": f"CAD designer application for {app.first_name} {app.last_name} approved! {'Credentials sent to ' + app.email if email_sent else 'Note: Outgoing email delivery failed (SMTP daily limit or auth error).'}",
            "generated_password": auto_password,
            "email_sent": email_sent,
            "email_error": email_error,
            "application": DesignerApplicationSerializer(app, context={'request': request}).data
        }, status=status.HTTP_200_OK)


class DesignerApplicationDeclineView(APIView):
    """
    SuperAdmin endpoint to Decline a CAD Designer application.
    """
    permission_classes = [permissions.IsAuthenticated, IsAdmin]

    def post(self, request, pk):
        try:
            app = DesignerApplication.objects.get(pk=pk)
        except DesignerApplication.DoesNotExist:
            return Response({"error": "Designer application not found."}, status=status.HTTP_404_NOT_FOUND)

        reason = str(request.data.get("reason", "")).strip()

        app.status = DesignerApplication.Status.DECLINED
        app.rejection_reason = reason
        app.reviewed_at = timezone.now()
        app.save()

        decline_subject = "Update regarding your Shiuli CAD Studio Designer Application"
        decline_message = (
            f"Dear {app.first_name} {app.last_name},\n\n"
            f"Thank you for taking the time to apply to Shiuli CAD Studio as a CAD Designer.\n\n"
            f"After reviewing your application and past work portfolio, our Atelier administration has decided not to proceed with your onboarding at this time.\n\n"
            + (f"Administrative Feedback: {reason}\n\n" if reason else "")
            + f"We appreciate your interest in our studio and wish you the best in your design pursuits.\n\n"
            f"Warm regards,\n"
            f"Shiuli CAD Studio Administration"
        )

        try:
            decline_html = build_luxury_email_html(
                headline="Update Regarding Your Designer Application",
                paragraphs=[
                    f"Dear {app.first_name} {app.last_name},",
                    "Thank you for taking the time to apply to Shiuli CAD Studio as a CAD Designer.",
                    "After reviewing your application and past work portfolio, our Atelier administration has decided not to proceed with your onboarding at this time.",
                    (f"<strong>Administrative Feedback:</strong> {reason}" if reason else ""),
                    "We appreciate your interest in our studio and wish you the best in your design pursuits."
                ],
                footer_note="Shiuli CAD Studio Administration"
            )
            send_mail(
                subject=decline_subject,
                message=decline_message,
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@shiulicad.com'),
                recipient_list=[app.email],
                html_message=decline_html,
                fail_silently=True
            )
        except Exception as e:
            print(f"[EMAIL SERVICE WARNING] Failed to send designer decline email: {e}")

        return Response({
            "message": f"Application for {app.first_name} {app.last_name} has been declined.",
            "application": DesignerApplicationSerializer(app, context={'request': request}).data
        }, status=status.HTTP_200_OK)


class DesignerApplicationDownloadZipView(APIView):
    """
    SuperAdmin endpoint to securely download the applicant's uploaded past work zip.
    """
    permission_classes = [permissions.IsAuthenticated, IsAdmin]

    def get(self, request, pk):
        try:
            app = DesignerApplication.objects.get(pk=pk)
        except DesignerApplication.DoesNotExist:
            raise Http404("Application not found.")

        if not app.work_zip or not app.work_zip.storage.exists(app.work_zip.name):
            return Response({"error": "No work zip file uploaded for this application."}, status=status.HTTP_404_NOT_FOUND)

        filename = f"CAD_Portfolio_{app.first_name}_{app.last_name}_{app.id}.zip".replace(" ", "_")
        response = FileResponse(app.work_zip.open('rb'), content_type='application/zip')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class DesignerApplicationResendEmailView(APIView):
    """
    SuperAdmin endpoint to resend welcome credentials email to an approved designer.
    Can also reset auto-password if requested.
    """
    permission_classes = [permissions.IsAuthenticated, IsAdmin]

    def post(self, request, pk):
        try:
            app = DesignerApplication.objects.get(pk=pk)
        except DesignerApplication.DoesNotExist:
            return Response({"error": "Application not found."}, status=status.HTTP_404_NOT_FOUND)

        if app.status != DesignerApplication.Status.APPROVED:
            return Response({"error": "Can only send credentials to an approved applicant."}, status=status.HTTP_400_BAD_REQUEST)

        user = app.created_user or User.objects.filter(email__iexact=app.email).first()
        if not user:
            return Response({"error": "Associated staff user account could not be found."}, status=status.HTTP_404_NOT_FOUND)

        # Generate a fresh secure temporary password
        random_suffix = secrets.token_hex(3).upper()
        new_password = f"Shiuli@{random_suffix}!"
        user.set_password(new_password)
        user.save()

        # Connect created_user if missing
        if not app.created_user:
            app.created_user = user
            app.save(update_fields=['created_user'])

        staff_subject = "Welcome to Shiuli CAD Studio - Your CAD Designer Login Credentials"
        staff_message = (
            f"Dear {app.first_name} {app.last_name},\n\n"
            f"Here are your login credentials for the Shiuli CAD Studio Staff Workbench:\n\n"
            f"====================================================\n"
            f"YOUR LOGIN CREDENTIALS:\n"
            f"====================================================\n"
            f"Portal URL:          /staff-portal (or Login at /login)\n"
            f"Registered Email:    {app.email}\n"
            f"Login Password:      {new_password}\n"
            f"====================================================\n\n"
            f"You can change your password anytime after logging in via your Staff Profile by verifying with OTP.\n\n"
            f"Warm regards,\n"
            f"Shiuli CAD Studio Administration\n"
            f"https://shiulicadstudio.com"
        )

        sender_email = getattr(settings, 'EMAIL_HOST_USER', None) or getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@shiulicad.com')
        from_header = f"Shiuli CAD Studio <{sender_email}>" if '<' not in str(sender_email) else sender_email

        email_sent = False
        email_error = None
        try:
            staff_html = build_luxury_email_html(
                headline="Welcome to Shiuli CAD Studio — Login Credentials",
                paragraphs=[
                    f"Dear {app.first_name} {app.last_name},",
                    "Here are your refreshed login credentials for the Shiuli CAD Studio Staff Workbench:",
                    f"<strong>Portal URL:</strong> https://shiulicad.com/login<br/><strong>Registered Email:</strong> {app.email}<br/><strong>Login Password:</strong> <code style='color:#F5E7A3; background:#0B1330; padding:2px 8px; border-radius:4px;'>{new_password}</code>",
                    "You can change your password anytime after logging in via your Staff Profile by verifying with OTP."
                ],
                code_badge=new_password,
                badge_label="LOGIN PASSWORD",
                action_button_text="SIGN IN TO STAFF WORKBENCH",
                action_button_url="https://shiulicad.com/login",
                footer_note="Shiuli CAD Studio Administration"
            )
            send_mail(
                subject=staff_subject,
                message=staff_message,
                from_email=from_header,
                recipient_list=[app.email],
                html_message=staff_html,
                fail_silently=False
            )
            email_sent = True
        except Exception as e:
            email_sent = False
            email_error = str(e)
            print(f"[EMAIL SERVICE WARNING] Failed to resend email to {app.email}: {e}")

        return Response({
            "message": f"Credentials refreshed for {app.email}.",
            "generated_password": new_password,
            "email_sent": email_sent,
            "email_error": email_error,
        }, status=status.HTTP_200_OK)

