from rest_framework import serializers, exceptions
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from django.contrib.auth import get_user_model
from django.db import models
from django.utils import timezone
from .models import StaffProfile, DesignerApplication

User = get_user_model()

class StaffProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffProfile
        fields = [
            'id', 'max_concurrent_jobs', 'specialty_tags',
            'bio', 'rating_average', 'total_jobs_completed'
        ]

class UserSerializer(serializers.ModelSerializer):
    staff_profile = serializers.SerializerMethodField()
    profile_photo = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'role', 'phone_number', 'profile_photo', 'is_active_staff',
            'created_at', 'staff_profile'
        ]
        read_only_fields = ['id', 'role', 'created_at']

    def get_staff_profile(self, obj):
        try:
            if hasattr(obj, 'staff_profile') and obj.staff_profile:
                return StaffProfileSerializer(obj.staff_profile).data
        except Exception:
            pass
        return None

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

    def update(self, instance, validated_data):
        request = self.context.get('request')
        photo_data = request.data.get('profile_photo') if request else None

        if photo_data and isinstance(photo_data, str) and photo_data.startswith('data:image/'):
            try:
                import base64
                from django.core.files.base import ContentFile
                header, imgstr = photo_data.split(';base64,')
                ext = header.split('/')[-1]
                if ext.lower() in ['jpeg', 'pjpeg']:
                    ext = 'jpg'
                elif ext.lower() == 'png':
                    ext = 'png'
                elif ext.lower() == 'webp':
                    ext = 'webp'
                file_data = ContentFile(base64.b64decode(imgstr), name=f"profile_{instance.id}_{int(timezone.now().timestamp())}.{ext}")
                instance.profile_photo = file_data
                instance.save()
            except Exception as e:
                print('Error decoding profile photo base64:', e)
        elif request and 'profile_photo' in request.FILES:
            try:
                instance.profile_photo = request.FILES['profile_photo']
                instance.save()
            except Exception as e:
                print('Error saving uploaded profile photo:', e)
        elif request and 'profile_photo' in request.data and (photo_data == '' or photo_data is None):
            instance.profile_photo = None
            instance.save(update_fields=['profile_photo'])

        user = super().update(instance, validated_data)

        staff_data = request.data.get('staff_profile') if request else None
        if staff_data and hasattr(user, 'staff_profile'):
            sp = user.staff_profile
            if 'specialty_tags' in staff_data:
                sp.specialty_tags = staff_data['specialty_tags']
            if 'bio' in staff_data:
                sp.bio = staff_data['bio']
            if 'max_concurrent_jobs' in staff_data:
                sp.max_concurrent_jobs = int(staff_data['max_concurrent_jobs'])
            sp.save()
        return user


class RegisterClientSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)

    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'first_name', 'last_name', 'phone_number']

    def create(self, validated_data):
        validated_data['role'] = User.Role.CLIENT
        user = User.objects.create_user(**validated_data)
        return user

class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        username_or_email = attrs.get(self.username_field, '')
        if isinstance(username_or_email, str):
            username_or_email = username_or_email.strip()

        password = attrs.get('password', '')

        # Check user existence and validate password explicitly for accurate feedback
        user_obj = None
        if username_or_email:
            user_obj = User.objects.filter(
                models.Q(email__iexact=username_or_email) | models.Q(username__iexact=username_or_email)
            ).first()

        if not user_obj:
            raise exceptions.AuthenticationFailed(
                'No account found with this email or username.',
                'account_not_found',
            )

        if not user_obj.is_active:
            raise exceptions.AuthenticationFailed(
                'This account is inactive or disabled. Please contact support.',
                'inactive_account',
            )

        if not user_obj.check_password(password):
            raise exceptions.AuthenticationFailed(
                'Incorrect password. Please check your password and try again.',
                'invalid_password',
            )

        attrs[self.username_field] = user_obj.username
        data = super().validate(attrs)
        user_serializer = UserSerializer(self.user)
        data['user'] = user_serializer.data
        data['role'] = self.user.role
        return data


class DesignerApplicationSerializer(serializers.ModelSerializer):
    work_zip_url = serializers.SerializerMethodField()

    class Meta:
        model = DesignerApplication
        fields = [
            'id', 'first_name', 'last_name', 'email', 'phone_number',
            'address', 'city', 'state', 'country', 'pincode',
            'experience', 'portfolio_link', 'work_zip', 'work_zip_url',
            'status', 'admin_notes', 'rejection_reason', 'created_user',
            'created_at', 'updated_at', 'reviewed_at'
        ]
        read_only_fields = ['id', 'status', 'admin_notes', 'rejection_reason', 'created_user', 'created_at', 'updated_at', 'reviewed_at']

    def get_work_zip_url(self, obj):
        if obj.work_zip:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.work_zip.url)
                return obj.work_zip.url
            except Exception:
                return str(obj.work_zip)
        return None

