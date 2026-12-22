from django.db import models
from django.conf import settings
from django.utils.text import slugify

class Category(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(unique=True)
    parent = models.ForeignKey('self', null=True, blank=True, related_name='subcategories', on_delete=models.CASCADE)
    image = models.ImageField(upload_to="categories/", null=True, blank=True)
    image_url = models.URLField(max_length=500, blank=True, null=True)
    tagline = models.CharField(max_length=255, blank=True)
    display_order = models.PositiveIntegerField(default=0)
    commission_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=20.00,
        help_text="Studio commission percentage for this category (e.g. 20.00 for 20%)"
    )

    class Meta:
        verbose_name_plural = 'Categories'
        ordering = ['display_order', 'name']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)


class DesignStyle(models.Model):
    name = models.CharField(max_length=50)

    def __str__(self):
        return self.name


from django.core.files.storage import FileSystemStorage

protected_cad_storage = FileSystemStorage(
    location=getattr(settings, 'PROTECTED_MEDIA_ROOT', settings.BASE_DIR / 'protected_media'),
    base_url='/protected_media/'
)

class Product(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending Approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    title = models.CharField(max_length=200)
    slug = models.SlugField(unique=True)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    style_tags = models.ManyToManyField(DesignStyle, blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        limit_choices_to={'role__in': ['staff', 'admin']}
    )
    price = models.DecimalField(max_digits=10, decimal_places=2)
    compare_at_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    staff_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Staff asking price or net payout"
    )
    commission_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=20.00,
        help_text="Category commission rate percentage applied at listing"
    )
    commission_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0.00,
        help_text="Calculated studio commission in currency"
    )
    agreed_terms = models.BooleanField(
        default=False,
        help_text="Staff agreed to commission and watertight CAD terms"
    )
    is_active = models.BooleanField(
        default=True,
        help_text="Whether this product is active and visible in catalog"
    )
    commercial_price_markup = models.DecimalField(max_digits=5, decimal_places=2, default=80.00, help_text="Percentage markup for Commercial Mass license (e.g. 80.00 for +80%)")
    atelier_license_desc = models.TextField(default="Workshop & bespoke client casts", help_text="Short description of Atelier License")
    commercial_license_desc = models.TextField(default="Global factory manufacturing & mass production", help_text="Short description of Commercial Mass License")
    description = models.TextField()
    metal_weight_grams = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    stone_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    rejection_reason = models.TextField(blank=True)
    is_bestseller = models.BooleanField(default=False)
    is_new = models.BooleanField(default=True)
    is_featured = models.BooleanField(default=False)
    show_in_about = models.BooleanField(
        default=False,
        help_text="Whether this product's primary photo is featured in the About Us page 6-photo showcase"
    )
    about_display_order = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        help_text="Display slot (1-6) on the About Us page"
    )
    class PricingMode(models.TextChoices):
        GLOBAL = "global", "Global Pricing"
        REGIONAL = "regional", "Country-Based Tier Pricing"

    pricing_mode = models.CharField(
        max_length=20,
        choices=PricingMode.choices,
        default=PricingMode.GLOBAL,
        help_text="Pricing mode: 'global' uses standard price; 'regional' uses 5-tier country assignments."
    )
    regional_pricing = models.JSONField(
        default=dict,
        blank=True,
        help_text="Configuration for the 5 pricing groups (Base Country, Tier 1, Tier 2, Tier 3, Rest of the World)"
    )
    casting_tips = models.TextField(blank=True)
    specs = models.JSONField(default=dict, blank=True)
    formats_available = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} (${self.price})"

    def save(self, *args, **kwargs):
        from decimal import Decimal
        if not self.slug:
            base_slug = slugify(self.title)
            slug = base_slug
            counter = 1
            while Product.objects.filter(slug=slug).exclude(id=self.id).exists():
                slug = f"{base_slug}-{counter}"
                counter += 1
            self.slug = slug

        if self.uploaded_by and getattr(self.uploaded_by, 'role', '') == 'staff':
            if self.commission_rate is None:
                cat_comm = getattr(self.category, 'commission_percentage', None) if self.category else None
                self.commission_rate = cat_comm if cat_comm is not None else Decimal('20.00')
            if self.price is not None:
                comm_pct = self.commission_rate or Decimal('20.00')
                self.commission_amount = round(Decimal(str(self.price)) * (Decimal(str(comm_pct)) / Decimal('100.00')), 2)
                if self.staff_price is None:
                    self.staff_price = round(Decimal(str(self.price)) - self.commission_amount, 2)

        super().save(*args, **kwargs)


class ProductImage(models.Model):
    product = models.ForeignKey(Product, related_name="images", on_delete=models.CASCADE)
    image = models.ImageField(upload_to="products/images/", blank=True, null=True)
    image_url = models.URLField(max_length=500, blank=True, null=True)
    is_primary = models.BooleanField(default=False)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['display_order', 'id']


def product_file_upload_to(instance, filename):
    import os
    # Sanitize filename to prevent directory traversal
    safe_name = os.path.basename(filename).replace(' ', '_')
    if instance.file_type in [ProductFile.FileType.FILE_3DM, ProductFile.FileType.STL, ProductFile.FileType.ZIP]:
        return f"cad/{instance.file_type}/{safe_name}"
    return f"products/previews/{safe_name}"


class ProductFile(models.Model):
    class FileType(models.TextChoices):
        FILE_3DM = "3dm", "3DM (Rhino)"
        STL = "stl", "STL"
        RENDER = "render", "Render Image"
        VIDEO = "video", "360 Video"
        ZIP = "zip", "ZIP Archive (all CAD files)"

    class StorageProvider(models.TextChoices):
        LOCAL = "local", "Local Disk"
        GDRIVE = "gdrive", "Google Drive"

    product = models.ForeignKey(Product, related_name="files", on_delete=models.CASCADE)
    file_type = models.CharField(max_length=10, choices=FileType.choices)
    storage_provider = models.CharField(
        max_length=10,
        choices=StorageProvider.choices,
        default=StorageProvider.LOCAL,
        help_text="Storage provider: 'local' (protected_media) or 'gdrive' (Google Drive)"
    )
    drive_file_id = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        db_index=True,
        help_text="Google Drive file ID when storage_provider is gdrive"
    )
    file = models.FileField(upload_to=product_file_upload_to, storage=protected_cad_storage, blank=True, null=True)
    original_filename = models.CharField(max_length=500, blank=True, default='')
    file_size_bytes = models.PositiveBigIntegerField(null=True, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.product.title} - {self.get_file_type_display()}"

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


from django.db.models.signals import post_delete
from django.dispatch import receiver

@receiver(post_delete, sender=ProductFile)
def cleanup_product_file_storage(sender, instance, **kwargs):
    """
    Cleans up the underlying storage asset when a ProductFile record is deleted,
    preventing orphaned files in Google Drive or on local disk.
    """
    import logging
    logger = logging.getLogger(__name__)

    if instance.storage_provider == ProductFile.StorageProvider.GDRIVE and instance.drive_file_id:
        try:
            from apps.core.gdrive_service import delete_file
            delete_file(instance.drive_file_id)
        except Exception as e:
            logger.warning("Failed to delete Google Drive file %s on ProductFile delete: %s", instance.drive_file_id, e)
    elif instance.file:
        try:
            instance.file.delete(save=False)
        except Exception as e:
            logger.warning("Failed to delete local file on ProductFile delete: %s", e)
