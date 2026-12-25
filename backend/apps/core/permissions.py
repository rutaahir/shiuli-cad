from rest_framework import permissions


def is_admin_user(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and getattr(user, 'is_active', True)
        and (
            getattr(user, 'role', '') == 'admin'
            or getattr(user, 'is_staff', False)
            or getattr(user, 'is_superuser', False)
        )
    )


def is_staff_manager_user(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and getattr(user, 'is_active', True)
        and getattr(user, 'role', '') == 'staff_manager'
        and not getattr(user, 'is_superuser', False)
    )


def is_admin_or_staff_manager_user(user) -> bool:
    return is_admin_user(user) or is_staff_manager_user(user)


def mask_contact_text(text: str) -> str:
    """Scrub phone numbers, emails, WhatsApp, and Telegram contact details from text for Staff Manager."""
    if not text:
        return ''
    import re
    cleaned = str(text)
    cleaned = re.sub(
        r'(?im)^(?:\s*[•\-*]\s*)?(?:WhatsApp|WhatsApp\s*/\s*Phone|Phone|Phone Number|Mobile|Cell|Tel|Email|Email Address|Telegram|Address|City|Country|Pincode)\s*:\s*[^\n\r]*$',
        '',
        cleaned,
    )
    cleaned = re.sub(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[hidden]', cleaned)
    cleaned = re.sub(r'(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)', '[hidden]', cleaned)
    cleaned = re.sub(r'https?://(?:wa\.me|t\.me|api\.whatsapp\.com)/\S+', '[hidden]', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    return cleaned.strip()


class IsClient(permissions.BasePermission):
    """Permission check for Client user role."""
    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            request.user.role == 'client'
        )

class IsStaff(permissions.BasePermission):
    """Permission check for CAD Designer (Staff) or Admin user role."""
    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            (
                (request.user.role == 'staff' and getattr(request.user, 'is_active_staff', True)) or
                request.user.role == 'admin' or
                request.user.is_staff or
                request.user.is_superuser
            )
        )

class IsStaffManager(permissions.BasePermission):
    """Permission check strictly for active Staff Manager role."""
    def has_permission(self, request, view):
        return is_staff_manager_user(request.user)

class IsAdmin(permissions.BasePermission):
    """Permission check for Super Admin user role."""
    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            (request.user.role == 'admin' or request.user.is_staff or request.user.is_superuser)
        )

class IsAdminOrStaffManager(permissions.BasePermission):
    """Permission check for Super Admin or active Staff Manager."""
    def has_permission(self, request, view):
        return is_admin_or_staff_manager_user(request.user)

class IsStaffOrAdmin(permissions.BasePermission):
    """Permission check for Staff or Admin."""
    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            (request.user.role in ['staff', 'admin'] or request.user.is_superuser)
        )

class IsClientOrAdmin(permissions.BasePermission):
    """Permission check for Client or Admin."""
    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            (request.user.role in ['client', 'admin'] or request.user.is_superuser)
        )
