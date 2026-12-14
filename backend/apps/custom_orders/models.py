from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.conf import settings
from apps.catalog.models import Category, Product

class OptionGroup(models.Model):
    key = models.SlugField(max_length=100, unique=True)
    label = models.CharField(max_length=100)
    applies_to_categories = models.ManyToManyField(Category, blank=True)
    is_required = models.BooleanField(default=True)
    allows_other = models.BooleanField(default=False)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['display_order', 'id']

    def __str__(self):
        return self.label


class OptionValue(models.Model):
    class ModifierType(models.TextChoices):
        FLAT = "flat", "Flat Add-on"
        PERCENT = "percent", "Percentage Multiplier"

    group = models.ForeignKey(OptionGroup, related_name="values", on_delete=models.CASCADE)
    label = models.CharField(max_length=100)
    price_modifier = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    modifier_type = models.CharField(max_length=10, choices=ModifierType.choices, default=ModifierType.FLAT)
    swatch_color = models.CharField(max_length=7, blank=True)
    icon = models.CharField(max_length=50, blank=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['display_order', 'id']

    def __str__(self):
        return f"{self.group.label} -> {self.label}"


class AestheticStyle(models.Model):
    name = models.CharField(max_length=100)
    price_addon = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['display_order', 'id']

    def __str__(self):
        return self.name


class MetalAlloy(models.Model):
    name = models.CharField(max_length=100)
    swatch_color = models.CharField(max_length=7, default="#D4AF37")  # hex e.g. #D4AF37
    price_multiplier = models.DecimalField(max_digits=4, decimal_places=2, default=1.00)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['display_order', 'id']

    def __str__(self):
        return self.name


class GemstoneOption(models.Model):
    stone_type = models.CharField(max_length=50)   # Diamond, Sapphire, Emerald, Ruby, etc.
    cut_type = models.CharField(max_length=50)      # Round Brilliant, Oval Cut, Emerald Cut, etc.
    price_per_unit = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    def __str__(self):
        return f"{self.stone_type} - {self.cut_type}"


class PricingRule(models.Model):
    category = models.OneToOneField(Category, on_delete=models.CASCADE, related_name="pricing_rule")
    base_price = models.DecimalField(max_digits=10, decimal_places=2, default=75.00)

    def __str__(self):
        return f"{self.category.name}: ₹{self.base_price}"


class CustomRequest(models.Model):
    class Status(models.TextChoices):
        NEW = "new", "New"
        QUOTED = "quoted", "Price Quoted"
        NEGOTIATING = "negotiating", "Negotiating"
        AGREED = "agreed", "Agreed"
        REJECTED = "rejected", "Rejected"
        EXPIRED = "expired", "Expired (Unpaid > 30 Days)"

    class Intent(models.TextChoices):
        QUOTE_ONLY = "quote_only", "Request a Quote"
        PLACE_ORDER = "place_order", "Submit Custom Order"

    class Mode(models.TextChoices):
        STEP_BY_STEP = "step_by_step", "Step by Step"
        QUICK = "quick", "Quick Request"

    class RingSizeStandard(models.TextChoices):
        US = "us", "US"
        UK = "uk", "UK"
        EU = "eu", "EU"
        IN = "in", "Indian"
        IN_HK = "in_hk", "Indian / HK"
        MM = "mm", "Diameter mm"

    client = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="custom_requests"
    )
    request_mode = models.CharField(max_length=20, choices=Mode.choices, default=Mode.STEP_BY_STEP)
    reference_product = models.ForeignKey(
        Product, null=True, blank=True, on_delete=models.SET_NULL, related_name="quick_custom_requests"
    )
    reference_image = models.ImageField(upload_to="custom_requests/references/", null=True, blank=True)
    voice_recording = models.FileField(upload_to="custom_requests/voice_notes/", null=True, blank=True)
    description = models.TextField(blank=True)
    contact_name = models.CharField(max_length=100, blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    contact_email = models.EmailField(blank=True)
    category = models.ForeignKey(Category, on_delete=models.SET_NULL, null=True, blank=True)
    aesthetic_style = models.ForeignKey(AestheticStyle, null=True, blank=True, on_delete=models.SET_NULL)
    metal_alloy = models.ForeignKey(MetalAlloy, null=True, blank=True, on_delete=models.SET_NULL)
    gemstone_preference_open = models.BooleanField(default=False)
    
    # Specification extensions
    ring_size = models.CharField(max_length=20, blank=True)
    ring_size_standard = models.CharField(max_length=10, choices=RingSizeStandard.choices, blank=True)
    target_weight_grams = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    budget_range = models.CharField(max_length=50, blank=True)
    needed_by_date = models.DateField(null=True, blank=True)
    is_metal_only = models.BooleanField(default=False)
    engraving_text = models.CharField(max_length=200, blank=True)
    engraving_font = models.CharField(max_length=50, blank=True)
    engraving_placement = models.CharField(max_length=100, blank=True)
    has_logo = models.BooleanField(default=False)
    logo_file = models.FileField(upload_to="custom_requests/logos/", null=True, blank=True)
    special_instructions = models.TextField(blank=True)
    client_consent_to_feature = models.BooleanField(default=False)
    delivery_speed = models.ForeignKey(
        OptionValue, null=True, blank=True, related_name="delivery_requests", on_delete=models.SET_NULL
    )
    catalog_references_data = models.JSONField(default=list, blank=True)
    submission_intent = models.CharField(max_length=20, choices=Intent.choices, default=Intent.QUOTE_ONLY)

    estimated_price_shown = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    timeline = models.CharField(max_length=20, default="standard")
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.NEW)
    agreed_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    advance_payment_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Admin-configured first/advance payment percentage (1-100). Defaults to PlatformSettings.advance_payment_percentage."
    )
    agreed_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Timestamp when price quote was agreed; used for 30-day unpaid auto-expiry."
    )
    admin_commission_percentage = models.DecimalField(max_digits=5, decimal_places=2, default=20.00)
    admin_call_notes = models.TextField(blank=True, default="", help_text="Admin consultation, call discussion notes, and private order information")
    created_at = models.DateTimeField(auto_now_add=True)

    def get_effective_advance_percentage(self):
        if self.advance_payment_percentage is not None and float(self.advance_payment_percentage) > 0:
            return min(100.0, max(1.0, float(self.advance_payment_percentage)))
        try:
            from apps.staff_management.models import PlatformSettings
            ps = PlatformSettings.load()
            if ps and ps.advance_payment_percentage is not None and float(ps.advance_payment_percentage) > 0:
                return min(100.0, max(1.0, float(ps.advance_payment_percentage)))
        except Exception:
            pass
        return 10.0

    def __str__(self):
        client_label = self.client.username if self.client else (self.contact_name or self.contact_email or "Admin-Managed Client")
        return f"Request #{self.id} by {client_label} ({self.submission_intent}/{self.status})"


class CustomRequestSelection(models.Model):
    request = models.ForeignKey(CustomRequest, related_name="selections", on_delete=models.CASCADE)
    group = models.ForeignKey(OptionGroup, on_delete=models.PROTECT)
    value = models.ForeignKey(OptionValue, null=True, blank=True, on_delete=models.PROTECT)
    other_text = models.CharField(max_length=200, blank=True)

    def __str__(self):
        val_str = self.value.label if self.value else (self.other_text or "None")
        return f"Req #{self.request_id} - {self.group.label}: {val_str}"


class CustomRequestStone(models.Model):
    class SizeUnit(models.TextChoices):
        CARAT = "carat", "Carat"
        MM = "mm", "mm"
        SIEVE = "sieve", "Sieve"

    request = models.ForeignKey(CustomRequest, related_name="stones", on_delete=models.CASCADE)
    stone_type = models.CharField(max_length=100)
    shape = models.CharField(max_length=50, blank=True)
    setting_style = models.CharField(max_length=50, blank=True)
    quantity = models.PositiveIntegerField(default=1)
    size_value = models.CharField(max_length=50, blank=True)
    size_unit = models.CharField(max_length=10, choices=SizeUnit.choices, default=SizeUnit.CARAT)
    color = models.CharField(max_length=50, blank=True)
    clarity = models.CharField(max_length=50, blank=True)
    is_center_stone = models.BooleanField(default=False)

    def __str__(self):
        return f"Req #{self.request_id} Stone: {self.quantity}x {self.stone_type} ({self.size_value} {self.size_unit})"


class CustomRequestGemstone(models.Model):
    request = models.ForeignKey(CustomRequest, related_name="gemstones", on_delete=models.CASCADE)
    stone_type = models.CharField(max_length=50)
    cut_type = models.CharField(max_length=50)
    carat_size = models.CharField(max_length=50, blank=True)
    quantity = models.PositiveIntegerField(default=1)

    def __str__(self):
        return f"Req #{self.request_id}: {self.quantity}x {self.stone_type} ({self.cut_type})"


class CustomRequestImage(models.Model):
    request = models.ForeignKey(CustomRequest, related_name="sketches", null=True, blank=True, on_delete=models.CASCADE)
    image = models.ImageField(upload_to="custom_requests/sketches/")
    is_draft = models.BooleanField(default=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Sketch #{self.id} (Req #{self.request_id or 'Draft'})"


class NegotiationMessage(models.Model):
    class SenderType(models.TextChoices):
        ADMIN = "admin", "Admin"
        CLIENT = "client", "Client"

    request = models.ForeignKey(CustomRequest, related_name="messages", on_delete=models.CASCADE)
    sender_type = models.CharField(max_length=10, choices=SenderType.choices)
    message = models.TextField(blank=True)
    offered_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Msg #{self.id} on Req #{self.request_id} by {self.sender_type}"


class Order(models.Model):
    class Status(models.TextChoices):
        AWAITING_PAYMENT = "awaiting_payment", "Awaiting Booking Payment"
        IN_DESIGN = "in_design", "In Pool (Awaiting Designer)"
        WITH_DESIGNER = "with_designer", "With CAD Designer"
        PENDING_REVIEW = "pending_review", "Pending Admin Quality Review"
        PREVIEW_READY = "preview_ready", "Design Preview Ready for Client"
        REVISION_REQUESTED = "revision_requested", "Changes Requested — Studio Reviewing"
        PENDING_FINAL_PAYMENT = "pending_final_payment", "Pending Final Payment"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class OrderType(models.TextChoices):
        READY = "ready", "Ready Design Purchase"
        CUSTOM = "custom", "Custom Order"
        FILE_EDIT = "file_edit", "CAD File Modification"

    client = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="orders"
    )
    order_type = models.CharField(max_length=20, choices=OrderType.choices)
    product = models.ForeignKey(Product, null=True, blank=True, on_delete=models.SET_NULL)
    custom_request = models.OneToOneField(CustomRequest, null=True, blank=True, on_delete=models.SET_NULL)
    file_edit_request = models.OneToOneField('file_edits.FileEditRequest', null=True, blank=True, on_delete=models.SET_NULL, related_name="cad_order")
    assigned_staff = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        related_name="assigned_orders",
        on_delete=models.SET_NULL,
        limit_choices_to={'role': 'staff'}
    )
    total_price = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=10, default="INR", blank=True)
    country_code = models.CharField(max_length=10, blank=True, default="")
    pricing_tier = models.CharField(max_length=50, blank=True, default="")
    original_price_usd = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    exchange_rate = models.DecimalField(max_digits=12, decimal_places=6, null=True, blank=True)
    pricing_snapshot = models.JSONField(default=dict, blank=True)
    admin_commission_percentage = models.DecimalField(max_digits=5, decimal_places=2, default=20.00)
    staff_payout_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    advance_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    advance_paid = models.BooleanField(default=False)
    balance_paid = models.BooleanField(default=False)
    status = models.CharField(max_length=30, choices=Status.choices, default=Status.AWAITING_PAYMENT)
    
    # Versioning & Revision Management
    current_version = models.PositiveIntegerField(default=1)

    # Deadline Configuration & Tracking (Stage 4B & 7 & 8)
    deadline_hours = models.PositiveIntegerField(default=72)
    due_at = models.DateTimeField(null=True, blank=True)
    is_overdue = models.BooleanField(default=False)
    warning_50_sent = models.BooleanField(default=False)
    warning_80_sent = models.BooleanField(default=False)

    # Quality Review & Previews (Stage 9 & 10)
    preview_image = models.ImageField(upload_to="custom_orders/previews/", null=True, blank=True)
    admin_review_notes = models.TextField(blank=True)
    admin_call_notes = models.TextField(blank=True, default="", help_text="Admin consultation, call discussion notes, and private order information")
    quality_approved = models.BooleanField(default=False)
    client_consent_to_feature = models.BooleanField(default=False)

    # Secure Single-Use CAD Deliverable Download Control
    download_enabled_by_admin = models.BooleanField(default=False)
    download_otp = models.CharField(max_length=10, blank=True)
    download_otp_created_at = models.DateTimeField(null=True, blank=True)
    download_token = models.CharField(max_length=64, blank=True)
    download_token_used = models.BooleanField(default=False)
    download_count = models.PositiveIntegerField(default=0)

    # Settlement Tracking (Stage 13)
    settlement_status = models.CharField(max_length=20, default='pending')

    # Soft delete tracking
    is_deleted = models.BooleanField(default=False, db_index=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    unassigned_since = models.DateTimeField(null=True, blank=True)
    assigned_at = models.DateTimeField(null=True, blank=True)
    handed_over_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def calculate_staff_payout(self):
        if self.total_price is not None:
            from decimal import Decimal
            pct = Decimal(str(self.admin_commission_percentage if self.admin_commission_percentage is not None else '20.00'))
            multiplier = max(Decimal('0.00'), (Decimal('100.00') - pct) / Decimal('100.00'))
            return round(Decimal(str(self.total_price)) * multiplier, 2)
        return Decimal('0.00')

    def save(self, *args, **kwargs):
        from decimal import Decimal
        from django.utils import timezone
        from datetime import timedelta, datetime, time

        if self.admin_commission_percentage is None:
            self.admin_commission_percentage = Decimal('20.00')
        if self.staff_payout_price is None and self.total_price is not None:
            self.staff_payout_price = self.calculate_staff_payout()

        # Dynamic deadline & due_at auto-synchronization
        if not self.due_at:
            if self.custom_request and self.custom_request.needed_by_date:
                try:
                    nb = self.custom_request.needed_by_date
                    if isinstance(nb, str):
                        from django.utils.dateparse import parse_date
                        nb = parse_date(nb)
                    if nb:
                        self.due_at = timezone.make_aware(datetime.combine(nb, time(23, 59, 59)))
                        diff_h = max(1, int((self.due_at - timezone.now()).total_seconds() / 3600))
                        self.deadline_hours = diff_h
                except Exception:
                    pass
            if not self.due_at and self.deadline_hours:
                base_time = self.assigned_at or self.created_at or timezone.now()
                self.due_at = base_time + timedelta(hours=self.deadline_hours)

        super().save(*args, **kwargs)

    def __str__(self):
        return f"Order #{self.id} ({self.order_type}) - {self.status}"


class OrderMilestone(models.Model):
    order = models.ForeignKey(Order, related_name="milestones", on_delete=models.CASCADE)
    stage = models.CharField(max_length=50)
    reached_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Order #{self.order_id} - {self.stage}"


class OrderDeliverable(models.Model):
    order = models.ForeignKey(Order, related_name="deliverables", on_delete=models.CASCADE)
    version = models.PositiveIntegerField(default=1)
    file_type = models.CharField(max_length=10)  # 3dm, stl, render, video
    storage_provider = models.CharField(max_length=10, default="local", help_text="Storage provider: 'local' or 'gdrive'")
    drive_file_id = models.CharField(max_length=255, blank=True, null=True, db_index=True)
    original_filename = models.CharField(max_length=500, blank=True, default='')
    file_size_bytes = models.PositiveBigIntegerField(null=True, blank=True)
    file = models.FileField(upload_to="orders/deliverables/", blank=True, null=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Order #{self.order_id} Deliverable v{self.version} ({self.file_type})"

    def save(self, *args, **kwargs):
        if self.file and not self.original_filename:
            import os
            self.original_filename = os.path.basename(self.file.name)
        if self.file and not self.file_size_bytes:
            try:
                self.file_size_bytes = self.file.size
            except Exception:
                pass
        super().save(*args, **kwargs)


@receiver(post_delete, sender=OrderDeliverable)
def cleanup_order_deliverable_storage(sender, instance, **kwargs):
    """
    Cleans up underlying storage asset when an OrderDeliverable is deleted.
    """
    import logging
    logger = logging.getLogger(__name__)

    if instance.storage_provider == 'gdrive' and instance.drive_file_id:
        try:
            from apps.core.gdrive_service import delete_file
            delete_file(instance.drive_file_id)
        except Exception as e:
            logger.warning("Failed to delete Google Drive file %s on OrderDeliverable delete: %s", instance.drive_file_id, e)
    elif instance.file:
        try:
            instance.file.delete(save=False)
        except Exception as e:
            logger.warning("Failed to delete local deliverable file on delete: %s", e)


class RevisionRequest(models.Model):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        IN_PROGRESS = "in_progress", "In Progress"
        ADDRESSED = "addressed", "Addressed"
        CLOSED = "closed", "Closed"

    order = models.ForeignKey(Order, related_name="revision_requests", on_delete=models.CASCADE)
    deliverable_version = models.PositiveIntegerField(default=1)
    revision_number = models.PositiveIntegerField(default=1)
    client = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="revision_requests"
    )
    comment = models.TextField()
    voice_note = models.FileField(upload_to="orders/revisions/voice/", null=True, blank=True)
    reference_image = models.ImageField(upload_to="orders/revisions/images/", null=True, blank=True)
    is_paid = models.BooleanField(default=True)
    fee_charged = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    addressed_at = models.DateTimeField(null=True, blank=True)
    addressed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="addressed_revisions"
    )

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"Revision #{self.revision_number} on Order #{self.order_id} ({self.status})"
