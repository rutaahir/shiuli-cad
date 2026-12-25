from rest_framework import serializers
from apps.core.permissions import is_staff_manager_user
from .models import Notification, ContactMessage

class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ['id', 'recipient', 'title', 'body', 'notification_type', 'related_order', 'is_read', 'created_at']
        read_only_fields = ['id', 'recipient', 'created_at']


class ContactMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactMessage
        fields = ['id', 'name', 'email', 'phone', 'subject', 'message', 'is_read', 'created_at', 'ip_address']
        read_only_fields = ['id', 'created_at', 'ip_address']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if is_staff_manager_user(user):
            data['email'] = ''
            data['phone'] = ''
            data['ip_address'] = ''
        return data


