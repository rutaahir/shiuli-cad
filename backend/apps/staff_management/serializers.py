from django.db import models
from rest_framework import serializers
from apps.accounts.models import User, StaffProfile, DesignerApplication
from apps.custom_orders.models import Order
from apps.core.permissions import is_staff_manager_user
from .models import PlatformSettings

from apps.core.email_service import mask_email

class PlatformSettingsSerializer(serializers.ModelSerializer):
    email_configured = serializers.SerializerMethodField()
    masked_smtp_email = serializers.SerializerMethodField()
    smtp_email = serializers.CharField(required=False, allow_blank=True)
    smtp_app_password = serializers.SerializerMethodField()
    smtp_updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model = PlatformSettings
        fields = [
            'id', 'studio_name', 'timezone', 'default_max_job_limit',
            'assignment_mode', 'auto_escalation_minutes', 'advance_payment_percentage',
            'studio_upi_id', 'studio_qr_code', 'studio_qr_code_url', 'cash_check_instructions',
            'free_revisions_allowed', 'extra_revision_fee',
            'bank_beneficiary_name', 'bank_name', 'bank_account_number',
            'bank_ifsc_code', 'bank_swift_code', 'bank_branch', 'bank_account_type', 'bank_notes',
            'email_configured', 'masked_smtp_email', 'smtp_email', 'smtp_app_password',
            'smtp_updated_by_name', 'smtp_updated_at'
        ]
        read_only_fields = ['smtp_updated_at', 'smtp_updated_by_name']

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get('request')
        is_admin = bool(
            request and request.user and request.user.is_authenticated and
            (getattr(request.user, 'role', '') == 'admin' or request.user.is_superuser)
        )
        if not is_admin:
            self.fields.pop('smtp_app_password', None)

    def get_email_configured(self, obj):
        return bool(obj.smtp_email and obj.smtp_app_password_encrypted)

    def get_masked_smtp_email(self, obj):
        return mask_email(obj.smtp_email) if obj.smtp_email else ""

    def get_smtp_app_password(self, obj):
        request = self.context.get('request')
        is_admin = (
            request and request.user and request.user.is_authenticated and
            (getattr(request.user, 'role', '') == 'admin' or request.user.is_superuser or request.user.is_staff)
        )
        if is_admin and obj.smtp_app_password_encrypted:
            from apps.core.email_service import decrypt_credential
            return decrypt_credential(obj.smtp_app_password_encrypted)
        return ""

    def get_smtp_updated_by_name(self, obj):
        if obj.smtp_updated_by:
            return obj.smtp_updated_by.get_full_name() or obj.smtp_updated_by.username
        return None



class StaffListSerializer(serializers.ModelSerializer):
    profile_id = serializers.IntegerField(source='staff_profile.id', read_only=True, default=None, allow_null=True)
    profile_photo = serializers.SerializerMethodField()
    max_concurrent_jobs = serializers.IntegerField(source='staff_profile.max_concurrent_jobs', read_only=True, default=2)
    specialty_tags = serializers.CharField(source='staff_profile.specialty_tags', read_only=True, default='')
    bio = serializers.CharField(source='staff_profile.bio', read_only=True, default='')
    rating_average = serializers.DecimalField(source='staff_profile.rating_average', max_digits=3, decimal_places=2, read_only=True, default="5.00")
    total_jobs_completed = serializers.IntegerField(source='staff_profile.total_jobs_completed', read_only=True, default=0)
    current_load = serializers.SerializerMethodField()
    active_jobs = serializers.SerializerMethodField()
    registration_details = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name', 'phone_number',
            'profile_photo', 'is_active', 'is_active_staff', 'date_joined', 'profile_id', 'max_concurrent_jobs',
            'specialty_tags', 'bio', 'rating_average', 'total_jobs_completed',
            'current_load', 'active_jobs', 'registration_details'
        ]

    def get_registration_details(self, obj):
        request = self.context.get('request')
        # Check if designer application exists for this user
        app = DesignerApplication.objects.filter(
            models.Q(created_user=obj) | models.Q(email__iexact=obj.email)
        ).first()

        if app:
            work_zip_url = None
            if app.work_zip:
                try:
                    work_zip_url = request.build_absolute_uri(app.work_zip.url) if request else app.work_zip.url
                except Exception:
                    work_zip_url = None

            return {
                "application_id": app.id,
                "first_name": app.first_name,
                "last_name": app.last_name,
                "email": app.email,
                "phone_number": app.phone_number,
                "address": app.address,
                "city": app.city,
                "state": app.state,
                "country": app.country,
                "pincode": app.pincode,
                "experience": app.experience,
                "portfolio_link": app.portfolio_link,
                "work_zip_url": work_zip_url,
                "applied_at": app.created_at,
                "reviewed_at": app.reviewed_at,
                "status": app.status,
                "admin_notes": app.admin_notes,
            }

        # If no explicit application found, derive from User and StaffProfile
        bio_exp = ""
        if hasattr(obj, 'staff_profile') and obj.staff_profile and obj.staff_profile.bio:
            bio_exp = obj.staff_profile.bio

        return {
            "application_id": None,
            "first_name": obj.first_name,
            "last_name": obj.last_name,
            "email": obj.email,
            "phone_number": obj.phone_number or "+91 98765 00000",
            "address": "Atelier Modeller Studio",
            "city": "Mumbai",
            "state": "Maharashtra",
            "country": "India",
            "pincode": "400002",
            "experience": bio_exp or "Senior CAD Modeller specialising in high-precision watertight jewellery geometry.",
            "portfolio_link": None,
            "work_zip_url": None,
            "applied_at": obj.date_joined,
            "reviewed_at": obj.date_joined,
            "status": "approved",
            "admin_notes": "Atelier In-House Designer",
        }

    def get_profile_photo(self, obj):
        if obj.profile_photo:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.profile_photo.url)
                return obj.profile_photo.url
            except Exception:
                return str(obj.profile_photo)
        return None

    def get_current_load(self, obj):
        return Order.objects.filter(
            assigned_staff=obj,
            status=Order.Status.WITH_DESIGNER,
            is_deleted=False
        ).count()

    def get_active_jobs(self, obj):
        orders = Order.objects.filter(
            assigned_staff=obj,
            status=Order.Status.WITH_DESIGNER,
            is_deleted=False
        ).select_related('custom_request', 'custom_request__category', 'custom_request__reference_product', 'client', 'product').order_by('-assigned_at')
        active_list = []
        for o in orders:
            title = f"Custom CAD Design #{o.id}"
            if o.product and hasattr(o.product, 'title') and o.product.title:
                title = o.product.title
            elif o.custom_request:
                if getattr(o.custom_request, 'reference_product', None) and getattr(o.custom_request.reference_product, 'title', None):
                    title = f"Custom: {o.custom_request.reference_product.title}"
                elif getattr(o.custom_request, 'category', None) and getattr(o.custom_request.category, 'name', None):
                    title = f"{o.custom_request.category.name} #{o.custom_request.id}"
                else:
                    title = f"Custom Request #{o.custom_request.id}"

            request = self.context.get('request')
            hide_client_contact = bool(request and is_staff_manager_user(getattr(request, 'user', None)))

            client_name = "Client"
            client_email = ""
            if o.client:
                client_name = o.client.get_full_name() or o.client.username
                if not hide_client_contact:
                    client_email = o.client.email or ""

            preview_url = None
            if o.preview_image:
                try:
                    preview_url = o.preview_image.url
                except Exception:
                    preview_url = None

            active_list.append({
                "id": o.id,
                "title": title,
                "client_name": client_name,
                "client_email": client_email,
                "status": o.status,
                "assigned_at": o.assigned_at,
                "deadline_hours": o.deadline_hours,
                "preview_image": preview_url
            })
        return active_list


class CreateStaffSerializer(serializers.ModelSerializer):
    max_concurrent_jobs = serializers.IntegerField(default=2, write_only=True)
    specialty_tags = serializers.CharField(required=False, allow_blank=True, write_only=True)
    bio = serializers.CharField(required=False, allow_blank=True, write_only=True)
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'password', 'first_name', 'last_name',
            'phone_number', 'max_concurrent_jobs', 'specialty_tags', 'bio'
        ]

    def create(self, validated_data):
        max_concurrent_jobs = validated_data.pop('max_concurrent_jobs', 2)
        specialty_tags = validated_data.pop('specialty_tags', '')
        bio = validated_data.pop('bio', '')
        password = validated_data.pop('password')

        validated_data['role'] = User.Role.STAFF
        validated_data['is_staff'] = True
        validated_data['is_active_staff'] = True
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()

        StaffProfile.objects.update_or_create(
            user=user,
            defaults={
                'max_concurrent_jobs': max_concurrent_jobs,
                'specialty_tags': specialty_tags,
                'bio': bio
            }
        )
        return user

    def to_representation(self, instance):
        return StaffListSerializer(instance, context=self.context).data


class StaffManagerListSerializer(serializers.ModelSerializer):
    profile_photo = serializers.SerializerMethodField()
    active_orders_count = serializers.SerializerMethodField()
    completed_orders_count = serializers.SerializerMethodField()
    assigned_orders = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'phone_number', 'profile_photo', 'role', 'is_active',
            'date_joined', 'created_at',
            'active_orders_count', 'completed_orders_count', 'assigned_orders',
        ]

    def get_active_orders_count(self, obj):
        from apps.custom_orders.models import Order
        return Order.objects.filter(
            assigned_staff=obj,
            is_deleted=False,
        ).exclude(status__in=[Order.Status.COMPLETED, Order.Status.CANCELLED]).count()

    def get_completed_orders_count(self, obj):
        from apps.custom_orders.models import Order
        return Order.objects.filter(
            assigned_staff=obj,
            is_deleted=False,
            status__in=[Order.Status.COMPLETED, Order.Status.PREVIEW_READY, Order.Status.PENDING_FINAL_PAYMENT],
        ).count()

    def get_assigned_orders(self, obj):
        from apps.custom_orders.models import Order
        orders = (
            Order.objects.filter(assigned_staff=obj, is_deleted=False)
            .select_related('custom_request', 'file_edit_request')
            .order_by('-created_at')[:25]
        )
        items = []
        for o in orders:
            title = f"Order #{o.id}"
            if o.is_file_edit and o.file_edit_request:
                title = f"CAD Edit: {o.file_edit_request.original_file_name or f'Order #{o.id}'}"
            elif o.custom_request:
                cat = o.custom_request.category.name if o.custom_request.category else 'Custom Jewellery'
                title = f"Bespoke {cat} (#{o.id})"
            items.append({
                'id': o.id,
                'title': title,
                'status': o.status,
                'current_version': o.current_version,
                'created_at': o.created_at,
                'due_at': o.due_at,
            })
        return items

    def get_profile_photo(self, obj):
        if obj.profile_photo:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.profile_photo.url)
                return obj.profile_photo.url
            except Exception:
                return str(obj.profile_photo)
        return None


class CreateStaffManagerSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    email = serializers.EmailField(required=False, allow_blank=True, default='')
    is_active = serializers.BooleanField(required=False, default=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'password',
            'first_name', 'last_name', 'phone_number', 'is_active'
        ]

    def validate_username(self, value):
        clean = (value or '').strip()
        if not clean:
            raise serializers.ValidationError("Login ID / username is required.")
        if User.objects.filter(username__iexact=clean).exists():
            raise serializers.ValidationError("A user with this login ID already exists.")
        return clean

    def validate_email(self, value):
        clean = (value or '').strip()
        if clean and User.objects.filter(email__iexact=clean).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return clean

    def create(self, validated_data):
        password = validated_data.pop('password')
        is_active = validated_data.pop('is_active', True)
        validated_data['role'] = User.Role.STAFF_MANAGER
        validated_data['is_staff'] = False
        validated_data['is_superuser'] = False
        validated_data['is_active'] = bool(is_active)
        validated_data['is_active_staff'] = bool(is_active)
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()
        return user

    def to_representation(self, instance):
        return StaffManagerListSerializer(instance, context=self.context).data


class UpdateStaffManagerSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, min_length=6)
    email = serializers.EmailField(required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            'username', 'email', 'first_name', 'last_name',
            'phone_number', 'is_active', 'password'
        ]

    def validate_username(self, value):
        clean = (value or '').strip()
        if not clean:
            raise serializers.ValidationError("Login ID / username cannot be empty.")
        qs = User.objects.filter(username__iexact=clean)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Another user already uses this login ID.")
        return clean

    def validate_email(self, value):
        clean = (value or '').strip()
        if clean:
            qs = User.objects.filter(email__iexact=clean)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError("Another user already uses this email.")
        return clean

    def update(self, instance, validated_data):
        new_password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if 'is_active' in validated_data:
            instance.is_active_staff = bool(validated_data['is_active'])
        if new_password and new_password.strip():
            instance.set_password(new_password.strip())
        instance.save()
        return instance

    def to_representation(self, instance):
        return StaffManagerListSerializer(instance, context=self.context).data


class UpdateStaffSerializer(serializers.ModelSerializer):
    max_concurrent_jobs = serializers.IntegerField(required=False)
    specialty_tags = serializers.CharField(required=False, allow_blank=True)
    bio = serializers.CharField(required=False, allow_blank=True)

    class Meta:
        model = User
        fields = ['first_name', 'last_name', 'phone_number', 'is_active_staff', 'max_concurrent_jobs', 'specialty_tags', 'bio']

    def update(self, instance, validated_data):
        profile_data = {}
        if 'max_concurrent_jobs' in validated_data:
            profile_data['max_concurrent_jobs'] = validated_data.pop('max_concurrent_jobs')
        if 'specialty_tags' in validated_data:
            profile_data['specialty_tags'] = validated_data.pop('specialty_tags')
        if 'bio' in validated_data:
            profile_data['bio'] = validated_data.pop('bio')

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if profile_data:
            profile, _ = StaffProfile.objects.get_or_create(user=instance)
            for attr, value in profile_data.items():
                setattr(profile, attr, value)
            profile.save()
            instance.staff_profile = profile

        return instance

    def to_representation(self, instance):
        return StaffListSerializer(instance, context=self.context).data


class StaffManagerListSerializer(serializers.ModelSerializer):
    profile_photo = serializers.SerializerMethodField()
    active_orders_count = serializers.SerializerMethodField()
    completed_orders_count = serializers.SerializerMethodField()
    assigned_orders = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'phone_number', 'profile_photo', 'role', 'is_active',
            'date_joined', 'created_at',
            'active_orders_count', 'completed_orders_count', 'assigned_orders',
        ]

    def get_active_orders_count(self, obj):
        from apps.custom_orders.models import Order
        return Order.objects.filter(
            assigned_staff=obj,
            is_deleted=False,
        ).exclude(status__in=[Order.Status.COMPLETED, Order.Status.CANCELLED]).count()

    def get_completed_orders_count(self, obj):
        from apps.custom_orders.models import Order
        return Order.objects.filter(
            assigned_staff=obj,
            is_deleted=False,
            status__in=[Order.Status.COMPLETED, Order.Status.PREVIEW_READY, Order.Status.PENDING_FINAL_PAYMENT],
        ).count()

    def get_assigned_orders(self, obj):
        from apps.custom_orders.models import Order
        orders = (
            Order.objects.filter(assigned_staff=obj, is_deleted=False)
            .select_related('custom_request', 'file_edit_request')
            .order_by('-created_at')[:25]
        )
        items = []
        for o in orders:
            title = f"Order #{o.id}"
            if o.is_file_edit and o.file_edit_request:
                title = f"CAD Edit: {o.file_edit_request.original_file_name or f'Order #{o.id}'}"
            elif o.custom_request:
                cat = o.custom_request.category.name if o.custom_request.category else 'Custom Jewellery'
                title = f"Bespoke {cat} (#{o.id})"
            items.append({
                'id': o.id,
                'title': title,
                'status': o.status,
                'current_version': o.current_version,
                'created_at': o.created_at,
                'due_at': o.due_at,
            })
        return items

    def get_profile_photo(self, obj):
        if obj.profile_photo:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.profile_photo.url)
                return obj.profile_photo.url
            except Exception:
                return str(obj.profile_photo)
        return None


class CreateStaffManagerSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    email = serializers.EmailField(required=False, allow_blank=True, default='')
    is_active = serializers.BooleanField(required=False, default=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'password',
            'first_name', 'last_name', 'phone_number', 'is_active'
        ]

    def validate_username(self, value):
        clean = (value or '').strip()
        if not clean:
            raise serializers.ValidationError("Login ID / username is required.")
        if User.objects.filter(username__iexact=clean).exists():
            raise serializers.ValidationError("A user with this login ID already exists.")
        return clean

    def validate_email(self, value):
        clean = (value or '').strip()
        if clean and User.objects.filter(email__iexact=clean).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return clean

    def create(self, validated_data):
        password = validated_data.pop('password')
        is_active = validated_data.pop('is_active', True)
        validated_data['role'] = User.Role.STAFF_MANAGER
        validated_data['is_staff'] = False
        validated_data['is_superuser'] = False
        validated_data['is_active'] = bool(is_active)
        validated_data['is_active_staff'] = bool(is_active)
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()
        return user

    def to_representation(self, instance):
        return StaffManagerListSerializer(instance, context=self.context).data


class UpdateStaffManagerSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, min_length=6)
    email = serializers.EmailField(required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            'username', 'email', 'first_name', 'last_name',
            'phone_number', 'is_active', 'password'
        ]

    def validate_username(self, value):
        clean = (value or '').strip()
        if not clean:
            raise serializers.ValidationError("Login ID / username cannot be empty.")
        qs = User.objects.filter(username__iexact=clean)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Another user already uses this login ID.")
        return clean

    def validate_email(self, value):
        clean = (value or '').strip()
        if clean:
            qs = User.objects.filter(email__iexact=clean)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError("Another user already uses this email.")
        return clean

    def update(self, instance, validated_data):
        new_password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if 'is_active' in validated_data:
            instance.is_active_staff = bool(validated_data['is_active'])
        if new_password and new_password.strip():
            instance.set_password(new_password.strip())
        instance.save()
        return instance

    def to_representation(self, instance):
        return StaffManagerListSerializer(instance, context=self.context).data

