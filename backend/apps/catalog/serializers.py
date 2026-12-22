from django.utils import timezone
from rest_framework import serializers
from .models import Category, DesignStyle, Product, ProductImage, ProductFile
from .pricing_service import detect_customer_country, resolve_product_pricing, validate_regional_pricing

class CategorySerializer(serializers.ModelSerializer):
    subcategories = serializers.SerializerMethodField()
    product_count = serializers.SerializerMethodField()
    parent_name = serializers.CharField(source='parent.name', read_only=True)
    image_display = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = [
            'id', 'name', 'slug', 'tagline', 'image', 'image_url', 'image_display',
            'parent', 'parent_name', 'display_order', 'commission_percentage', 'subcategories', 'product_count'
        ]

    def get_image_display(self, obj):
        if obj.image:
            request = self.context.get('request')
            return request.build_absolute_uri(obj.image.url) if request else obj.image.url
        return obj.image_url or ''

    def get_subcategories(self, obj):
        if obj.subcategories.exists():
            return CategorySerializer(obj.subcategories.all(), many=True, context=self.context).data
        return []

    def get_product_count(self, obj):
        # Count only APPROVED products for public display
        direct_count = obj.products.filter(status='approved').count()
        sub_count = Product.objects.filter(category__parent=obj, status='approved').count()
        return direct_count + sub_count

class DesignStyleSerializer(serializers.ModelSerializer):
    class Meta:
        model = DesignStyle
        fields = ['id', 'name']

class ProductImageSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ['id', 'image', 'image_url', 'is_primary', 'display_order']

    def get_image_url(self, obj):
        if obj.image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.image.url)
            return obj.image.url
        return obj.image_url or None

class ProductFileSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()
    file_size_mb = serializers.SerializerMethodField()

    class Meta:
        model = ProductFile
        fields = ['id', 'file_type', 'file', 'file_url', 'original_filename', 'file_size_bytes', 'file_size_mb', 'storage_provider', 'uploaded_at']

    def get_file_url(self, obj):
        try:
            request = self.context.get('request')
            if obj.storage_provider == 'gdrive' and obj.drive_file_id:
                # CAD files stored on Google Drive use secure proxy download endpoint
                download_path = f"/api/catalog/products/download/{obj.id}/"
                return request.build_absolute_uri(download_path) if request else download_path

            if obj.file:
                if obj.file_type in ['render', 'video']:
                    try:
                        return request.build_absolute_uri(obj.file.url) if request else obj.file.url
                    except Exception:
                        pass
                # Local CAD files (3dm, stl, zip) use secure download endpoint
                download_path = f"/api/catalog/products/download/{obj.id}/"
                return request.build_absolute_uri(download_path) if request else download_path
        except Exception:
            return None
        return None

    def get_file_size_mb(self, obj):
        if obj.file_size_bytes:
            return round(obj.file_size_bytes / (1024 * 1024), 2)
        try:
            if obj.file:
                return round(obj.file.size / (1024 * 1024), 2)
        except Exception:
            pass
        return None

def _compute_product_sales_earned_usd(obj):
    try:
        paid_purchases = obj.purchases.filter(status='paid')
        total_usd = 0.0
        comm = float(obj.commission_rate if obj.commission_rate is not None else 20.0)
        staff_share_pct = max(0.0, (100.0 - comm) / 100.0)
        for p in paid_purchases:
            if p.original_price_usd and float(p.original_price_usd) > 0:
                val = float(p.original_price_usd)
            else:
                price_paid = float(p.price_paid or 0.0)
                curr = (getattr(p, 'currency', 'USD') or 'USD').upper()
                from apps.catalog.pricing_service import get_usd_to_inr_rate
                rate = float(getattr(p, 'exchange_rate', None) or get_usd_to_inr_rate())
                if price_paid > 0:
                    val = round(price_paid / rate, 2) if (curr == 'INR' or price_paid > 500) else price_paid
                else:
                    val = float(obj.price or 0.0)
            total_usd += val * staff_share_pct
        return round(total_usd, 2)
    except Exception:
        return 0.0


def _populate_product_commission_fields(instance, data):
    comm = float(instance.commission_rate if instance.commission_rate is not None else 20.0)
    if data.get('price') is not None:
        price_val = float(data['price'])
        if data.get('staff_price') is None:
            data['staff_price'] = round(price_val * max(0.0, (100.0 - comm) / 100.0), 2)
        if not data.get('commission_amount') or float(data.get('commission_amount') or 0) == 0:
            if comm > 0:
                data['commission_amount'] = round(price_val * (comm / 100.0), 2)
    return data


class ProductListSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    category_slug = serializers.CharField(source='category.slug', read_only=True)
    parent_category_id = serializers.IntegerField(source='category.parent_id', read_only=True, allow_null=True)
    parent_category_slug = serializers.CharField(source='category.parent.slug', read_only=True, default='')
    parent_category_name = serializers.CharField(source='category.parent.name', read_only=True, default='')
    style_tags = DesignStyleSerializer(many=True, read_only=True)
    primary_image = serializers.SerializerMethodField()
    uploaded_by_name = serializers.SerializerMethodField()
    uploaded_by_avatar = serializers.SerializerMethodField()
    resolved_pricing = serializers.SerializerMethodField()
    sales_count = serializers.SerializerMethodField()
    sales_earned_usd = serializers.SerializerMethodField()
    in_portfolio = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id', 'title', 'slug', 'category', 'category_name', 'category_slug',
            'parent_category_id', 'parent_category_slug', 'parent_category_name',
            'style_tags',
            'price', 'compare_at_price', 'staff_price', 'commission_rate', 'commission_amount',
            'pricing_mode', 'regional_pricing', 'resolved_pricing',
            'is_active', 'agreed_terms', 'uploaded_by', 'uploaded_by_name', 'uploaded_by_avatar',
            'metal_weight_grams', 'stone_count',
            'status', 'is_bestseller', 'is_new', 'is_featured', 'show_in_about', 'about_display_order',
            'primary_image', 'created_at', 'sales_count', 'sales_earned_usd', 'in_portfolio'
        ]

    def get_in_portfolio(self, obj):
        try:
            from apps.portfolio.models import PortfolioItem
            from django.db.models import Q
            return PortfolioItem.objects.filter(
                Q(specs__source_product_id=obj.id) | Q(title__iexact=obj.title)
            ).exists()
        except Exception:
            return False

    def get_sales_count(self, obj):
        try:
            return obj.purchases.filter(status='paid').count()
        except Exception:
            return 0

    def get_sales_earned_usd(self, obj):
        return _compute_product_sales_earned_usd(obj)

    def to_representation(self, instance):
        return _populate_product_commission_fields(instance, super().to_representation(instance))

    def get_resolved_pricing(self, obj):
        request = self.context.get('request')
        country_code, _ = detect_customer_country(request)
        return resolve_product_pricing(obj, country_code=country_code)

    def get_uploaded_by_name(self, obj):
        if obj.uploaded_by:
            name = f"{obj.uploaded_by.first_name} {obj.uploaded_by.last_name}".strip()
            return name or obj.uploaded_by.username
        return "Studio Atelier"

    def get_uploaded_by_avatar(self, obj):
        if obj.uploaded_by and obj.uploaded_by.profile_photo:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.uploaded_by.profile_photo.url)
                return obj.uploaded_by.profile_photo.url
            except Exception:
                return str(obj.uploaded_by.profile_photo)
        return None

    def get_primary_image(self, obj):
        primary = obj.images.filter(is_primary=True).first() or obj.images.first()
        if primary:
            if primary.image:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(primary.image.url)
                return primary.image.url
            return primary.image_url
        return None

class ProductDetailSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    style_tags = DesignStyleSerializer(many=True, read_only=True)
    images = ProductImageSerializer(many=True, read_only=True)
    primary_image = serializers.SerializerMethodField()
    formats_available = serializers.SerializerMethodField()
    files = serializers.SerializerMethodField()
    has_purchased = serializers.SerializerMethodField()
    uploaded_by_name = serializers.SerializerMethodField()
    uploaded_by_avatar = serializers.SerializerMethodField()
    resolved_pricing = serializers.SerializerMethodField()
    sales_count = serializers.SerializerMethodField()
    sales_earned_usd = serializers.SerializerMethodField()
    in_portfolio = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id', 'title', 'slug', 'category', 'style_tags', 'uploaded_by',
            'uploaded_by_name', 'uploaded_by_avatar',
            'price', 'compare_at_price', 'staff_price', 'commission_rate', 'commission_amount',
            'pricing_mode', 'regional_pricing', 'resolved_pricing',
            'is_active', 'agreed_terms',
            'commercial_price_markup',
            'atelier_license_desc', 'commercial_license_desc',
            'description', 'metal_weight_grams',
            'stone_count', 'status', 'rejection_reason', 'is_bestseller',
            'is_new', 'is_featured', 'show_in_about', 'about_display_order', 'casting_tips', 'specs', 'formats_available',
            'images', 'primary_image', 'files', 'has_purchased', 'created_at', 'approved_at',
            'sales_count', 'sales_earned_usd', 'in_portfolio'
        ]

    def get_in_portfolio(self, obj):
        try:
            from apps.portfolio.models import PortfolioItem
            from django.db.models import Q
            return PortfolioItem.objects.filter(
                Q(specs__source_product_id=obj.id) | Q(title__iexact=obj.title)
            ).exists()
        except Exception:
            return False

    def get_sales_count(self, obj):
        try:
            return obj.purchases.filter(status='paid').count()
        except Exception:
            return 0

    def get_sales_earned_usd(self, obj):
        return _compute_product_sales_earned_usd(obj)

    def to_representation(self, instance):
        return _populate_product_commission_fields(instance, super().to_representation(instance))

    def get_resolved_pricing(self, obj):
        request = self.context.get('request')
        country_code, _ = detect_customer_country(request)
        return resolve_product_pricing(obj, country_code=country_code)

    def get_primary_image(self, obj):
        primary = obj.images.filter(is_primary=True).first() or obj.images.first()
        if primary:
            if primary.image:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(primary.image.url)
                return primary.image.url
            return primary.image_url
        return None

    def get_formats_available(self, obj):
        if obj.formats_available and len(obj.formats_available) > 0:
            return obj.formats_available
        file_types = list(obj.files.values_list('file_type', flat=True))
        if file_types:
            return [ft.upper() for ft in file_types]
        return []

    def get_uploaded_by_name(self, obj):
        if obj.uploaded_by:
            name = f"{obj.uploaded_by.first_name} {obj.uploaded_by.last_name}".strip()
            return name or obj.uploaded_by.username
        return "Studio Atelier"

    def get_uploaded_by_avatar(self, obj):
        if obj.uploaded_by and obj.uploaded_by.profile_photo:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.uploaded_by.profile_photo.url)
                return obj.uploaded_by.profile_photo.url
            except Exception:
                return str(obj.uploaded_by.profile_photo)
        return None

    def get_has_purchased(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        if request.user.role == 'admin':
            return True
        if request.user == obj.uploaded_by:
            return True
        # Check if client has a paid purchase for this product
        from apps.payments.models import Purchase
        return Purchase.objects.filter(
            buyer=request.user,
            product=obj,
            status='paid'
        ).exists()

    def get_files(self, obj):
        request = self.context.get('request')
        safe_files = []
        for pf in obj.files.all():
            size_mb = round(pf.file_size_bytes / (1024 * 1024), 2) if pf.file_size_bytes else None
            clean_name = pf.original_filename or (pf.file.name.split('/')[-1] if pf.file else f"{pf.file_type.upper()} File")
            
            # Preview renders and videos are public
            if pf.file_type in ['render', 'video']:
                url = request.build_absolute_uri(pf.file.url) if (request and pf.file) else None
                safe_files.append({
                    'id': pf.id,
                    'file_type': pf.file_type,
                    'original_filename': clean_name,
                    'file_size_mb': size_mb,
                    'file_url': url
                })
            else:
                # CAD geometry (.3DM / .STL) is NEVER served via direct file URLs
                safe_files.append({
                    'id': pf.id,
                    'file_type': pf.file_type,
                    'original_filename': clean_name,
                    'file_size_mb': size_mb,
                    'file_url': None,
                    'note': 'CAD files are delivered exclusively via secure email OTP verification link.'
                })
        return safe_files


class ProductWriteSerializer(serializers.ModelSerializer):
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all())
    style_tags = serializers.PrimaryKeyRelatedField(queryset=DesignStyle.objects.all(), many=True, required=False)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)

    class Meta:
        model = Product
        fields = [
            'id', 'slug', 'title', 'category', 'style_tags', 'price', 'compare_at_price',
            'staff_price', 'commission_rate', 'commission_amount', 'agreed_terms', 'is_active',
            'pricing_mode', 'regional_pricing',
            'commercial_price_markup', 'atelier_license_desc', 'commercial_license_desc',
            'description', 'metal_weight_grams', 'stone_count',
            'is_bestseller', 'is_new', 'is_featured', 'casting_tips', 'specs', 'formats_available',
            'status'
        ]
        read_only_fields = ['id', 'slug']

    def validate(self, data):
        pricing_mode = data.get('pricing_mode', getattr(self.instance, 'pricing_mode', 'global') if self.instance else 'global')
        regional_pricing = data.get('regional_pricing', getattr(self.instance, 'regional_pricing', {}) if self.instance else {})

        if pricing_mode == 'regional':
            try:
                clean_regional = validate_regional_pricing(regional_pricing)
                data['regional_pricing'] = clean_regional
                if not data.get('price'):
                    fallback_price = clean_regional.get('base_tier', {}).get('price_usd') or clean_regional.get('rest_of_world', {}).get('price_usd') or 20.00
                    data['price'] = fallback_price
            except ValueError as ve:
                raise serializers.ValidationError({"regional_pricing": str(ve)})

        return data

    def create(self, validated_data):
        style_tags = validated_data.pop('style_tags', [])
        user = self.context['request'].user if 'request' in self.context else None

        category = validated_data.get('category')
        if category and not validated_data.get('commission_rate'):
            validated_data['commission_rate'] = getattr(category, 'commission_percentage', 20.00)

        # Only Studio Super Admin products go live immediately on the public catalog.
        # Staff-uploaded products ALWAYS require explicit Admin Approval before going live.
        is_admin_user = user and (getattr(user, 'role', '') == 'admin' or getattr(user, 'is_superuser', False))
        if is_admin_user:
            validated_data['status'] = validated_data.get('status', Product.Status.APPROVED)
            if validated_data['status'] == Product.Status.APPROVED:
                validated_data['approved_at'] = timezone.now()
        else:
            validated_data['status'] = Product.Status.PENDING
            validated_data['approved_at'] = None

        if user and user.is_authenticated:
            validated_data['uploaded_by'] = user

        product = Product.objects.create(**validated_data)
        if style_tags:
            product.style_tags.set(style_tags)
        return product

    def update(self, instance, validated_data):
        style_tags = validated_data.pop('style_tags', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        user = self.context['request'].user if 'request' in self.context else None
        is_admin_user = user and (getattr(user, 'role', '') == 'admin' or getattr(user, 'is_superuser', False))
        if is_admin_user:
            if instance.status == Product.Status.APPROVED and not instance.approved_at:
                instance.approved_at = timezone.now()
        else:
            # When staff updates a product, it re-enters the pending queue for admin verification
            instance.status = Product.Status.PENDING
            instance.approved_at = None

        instance.save()
        if style_tags is not None:
            instance.style_tags.set(style_tags)
        return instance


ProductCreateSerializer = ProductWriteSerializer
