from rest_framework import serializers
from apps.accounts.serializers import UserSerializer
from apps.catalog.serializers import ProductListSerializer, CategorySerializer
from apps.core.permissions import is_staff_manager_user, mask_contact_text
from apps.catalog.pricing_service import get_usd_to_inr_rate
from apps.file_edits.models import FileEditRequest
from .models import (
    CustomRequest,
    NegotiationMessage,
    Order,
    OrderMilestone,
    OrderDeliverable,
    RevisionRequest,
    AestheticStyle,
    MetalAlloy,
    GemstoneOption,
    PricingRule,
    CustomRequestGemstone,
    CustomRequestImage,
    OptionGroup,
    OptionValue,
    CustomRequestSelection,
    CustomRequestStone
)


class OptionValueSerializer(serializers.ModelSerializer):
    group_key = serializers.CharField(source='group.key', read_only=True)
    key = serializers.SerializerMethodField()

    class Meta:
        model = OptionValue
        fields = [
            'id', 'group', 'group_key', 'key', 'label', 'price_modifier', 'modifier_type',
            'swatch_color', 'icon', 'is_active', 'display_order'
        ]

    def get_key(self, obj):
        return obj.label.lower().replace(' ', '_')


class OptionGroupSerializer(serializers.ModelSerializer):
    values = serializers.SerializerMethodField()
    options = serializers.SerializerMethodField()

    class Meta:
        model = OptionGroup
        fields = [
            'id', 'key', 'label', 'is_required', 'allows_other',
            'display_order', 'applies_to_categories', 'values', 'options'
        ]

    def get_values(self, obj):
        active_values = obj.values.filter(is_active=True).order_by('display_order', 'id')
        return OptionValueSerializer(active_values, many=True).data

    def get_options(self, obj):
        return self.get_values(obj)


class CustomRequestSelectionSerializer(serializers.ModelSerializer):
    group_key = serializers.CharField(source='group.key', read_only=True)
    group_label = serializers.CharField(source='group.label', read_only=True)
    value_label = serializers.SerializerMethodField()
    swatch_color = serializers.SerializerMethodField()
    price_modifier = serializers.DecimalField(source='value.price_modifier', max_digits=10, decimal_places=2, read_only=True)
    modifier_type = serializers.CharField(source='value.modifier_type', read_only=True)

    class Meta:
        model = CustomRequestSelection
        fields = [
            'id', 'group', 'group_key', 'group_label',
            'value', 'value_label', 'swatch_color', 'price_modifier', 'modifier_type',
            'other_text'
        ]

    def get_value_label(self, obj):
        if obj.value and obj.value.label:
            return obj.value.label
        return obj.other_text or ''

    def get_swatch_color(self, obj):
        if obj.value and obj.value.swatch_color:
            return obj.value.swatch_color
        return ''


class CustomRequestStoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomRequestStone
        fields = [
            'id', 'stone_type', 'shape', 'setting_style', 'quantity', 'size_value', 'size_unit',
            'color', 'clarity', 'is_center_stone'
        ]


class AestheticStyleSerializer(serializers.ModelSerializer):
    class Meta:
        model = AestheticStyle
        fields = ['id', 'name', 'price_addon', 'display_order']


class MetalAlloySerializer(serializers.ModelSerializer):
    class Meta:
        model = MetalAlloy
        fields = ['id', 'name', 'swatch_color', 'price_multiplier', 'display_order']


class GemstoneOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = GemstoneOption
        fields = ['id', 'stone_type', 'cut_type', 'price_per_unit']


class PricingRuleSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)

    class Meta:
        model = PricingRule
        fields = ['id', 'category', 'category_name', 'base_price']


class CustomRequestGemstoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomRequestGemstone
        fields = ['id', 'stone_type', 'cut_type', 'carat_size', 'quantity']


class CustomRequestImageSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = CustomRequestImage
        fields = ['id', 'image', 'image_url', 'is_draft', 'uploaded_at']

    def get_image_url(self, obj):
        request = self.context.get('request')
        if obj.image:
            return request.build_absolute_uri(obj.image.url) if request else obj.image.url
        return None


class NegotiationMessageSerializer(serializers.ModelSerializer):
    offered_price_usd = serializers.SerializerMethodField()
    offered_price_inr = serializers.SerializerMethodField()

    class Meta:
        model = NegotiationMessage
        fields = ['id', 'request', 'sender_type', 'message', 'offered_price', 'offered_price_usd', 'offered_price_inr', 'created_at']
        read_only_fields = ['id', 'sender_type', 'created_at']

    def get_offered_price_usd(self, obj):
        if obj.offered_price is None:
            return None
        return round(float(obj.offered_price), 2)

    def get_offered_price_inr(self, obj):
        if obj.offered_price is None:
            return None
        return int(round(float(obj.offered_price) * get_usd_to_inr_rate()))


from apps.payments.serializers import OrderPaymentStageSerializer


def resolve_catalog_references(obj, request=None):
    if hasattr(obj, 'catalog_references_data') and obj.catalog_references_data and len(obj.catalog_references_data) > 0:
        return obj.catalog_references_data

    import re
    text = f"{getattr(obj, 'special_instructions', '') or ''} {getattr(obj, 'description', '') or ''}"
    matches = re.findall(r'\[Ref SKU:\s*(\d+)(?:\s*-\s*([^\]]+))?\]', text)
    if matches:
        from apps.catalog.models import Product
        refs = []
        for m in matches:
            pid = m[0]
            title = m[1].strip() if m[1] else ''
            p = Product.objects.filter(id=pid).first()
            if not p and title:
                p = Product.objects.filter(title__icontains=title).first()

            if p:
                img_url = ''
                first_img = p.images.first()
                if first_img and first_img.image:
                    img_url = request.build_absolute_uri(first_img.image.url) if request else first_img.image.url
                refs.append({
                    'id': p.id,
                    'title': p.title,
                    'sku': f"SKU-{p.id}",
                    'price': float(p.price),
                    'image': img_url
                })
            elif title:
                fallback_img = ''
                lower_title = title.lower()
                if 'royal solitaire' in lower_title or 'ring' in lower_title:
                    fallback_img = '/unsplash-img/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1000&q=80'
                elif 'sapphire' in lower_title or 'pendant' in lower_title:
                    fallback_img = '/unsplash-img/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1000&q=80'
                elif 'bangle' in lower_title or 'bracelet' in lower_title:
                    fallback_img = '/unsplash-img/photo-1603561591411-07134e71a2a9?auto=format&fit=crop&w=1000&q=80'
                refs.append({
                    'id': pid,
                    'title': title,
                    'sku': f"SKU-{pid}",
                    'image': fallback_img
                })
        if refs:
            # Deduplicate by id and title
            seen = set()
            deduped = []
            for r in refs:
                key = (str(r.get('id')), r.get('title'))
                if key not in seen:
                    seen.add(key)
                    deduped.append(r)
            return deduped
    return []


def resolve_reference_image(obj, request=None):
    if obj.reference_image:
        return request.build_absolute_uri(obj.reference_image.url) if request else obj.reference_image.url

    cat_refs = resolve_catalog_references(obj, request)
    if cat_refs and isinstance(cat_refs, list) and len(cat_refs) > 0:
        first_img = cat_refs[0].get('image')
        if first_img:
            return first_img

    first_sketch = obj.sketches.first()
    if first_sketch and first_sketch.image:
        return request.build_absolute_uri(first_sketch.image.url) if request else first_sketch.image.url

    return None


def resolve_custom_request_category(obj):
    if obj.category and obj.category.name:
        return obj.category.name
    desc = f"{getattr(obj, 'description', '') or ''} {getattr(obj, 'special_instructions', '') or ''}"
    import re
    m = re.search(r'(?:Requirement|Category|Design Requirement):\s*([^\n\r•]+)', desc, re.IGNORECASE)
    if m:
        val = m.group(1).strip()
        if val and val.lower() not in ['none', 'not provided', 'null', 'custom jewellery cad design']:
            return val
    if obj.reference_product and obj.reference_product.category:
        return obj.reference_product.category.name
    return None


def resolve_custom_request_metal(obj):
    if obj.metal_alloy and obj.metal_alloy.name:
        return obj.metal_alloy.name
    desc = f"{getattr(obj, 'description', '') or ''} {getattr(obj, 'special_instructions', '') or ''}"
    import re
    full_m = re.search(r'(?:Full Metal Specification|Full Metal Alloy|Alloy):\s*([^\n\r•]+)', desc, re.IGNORECASE)
    if full_m and full_m.group(1).strip():
        return full_m.group(1).strip()
    mat_m = re.search(r'Material:\s*([^\n\r•]+)', desc, re.IGNORECASE)
    carat_m = re.search(r'(?:Carat / Purity|Purity|Carat):\s*([^\n\r•]+)', desc, re.IGNORECASE)
    if mat_m or carat_m:
        mat = mat_m.group(1).strip() if mat_m else ''
        carat = carat_m.group(1).strip() if carat_m else ''
        if mat and carat and carat.lower() not in mat.lower() and mat.lower() not in carat.lower():
            return f"{carat} {mat}"
        return mat or carat
    return None


def resolve_custom_request_swatch(obj):
    if obj.metal_alloy and obj.metal_alloy.swatch_color:
        return obj.metal_alloy.swatch_color
    metal_name = (resolve_custom_request_metal(obj) or '').lower()
    if 'rose' in metal_name:
        return '#E0A899'
    elif 'white' in metal_name or 'platinum' in metal_name or 'silver' in metal_name:
        return '#E5E7EB'
    elif 'gold' in metal_name or 'yellow' in metal_name:
        return '#F3C544'
    return '#CBD5E1'


class CustomRequestSerializer(serializers.ModelSerializer):
    client_name = serializers.SerializerMethodField()
    category_name = serializers.SerializerMethodField()
    aesthetic_style_name = serializers.CharField(source='aesthetic_style.name', read_only=True)
    metal_alloy_name = serializers.SerializerMethodField()
    metal_swatch_color = serializers.SerializerMethodField()
    delivery_speed_name = serializers.CharField(source='delivery_speed.label', read_only=True)
    reference_image = serializers.SerializerMethodField()
    catalog_references = serializers.SerializerMethodField()
    voice_recording_url = serializers.SerializerMethodField()
    reference_product_title = serializers.CharField(source='reference_product.title', read_only=True)
    reference_product_slug = serializers.CharField(source='reference_product.slug', read_only=True)
    reference_product_price = serializers.DecimalField(source='reference_product.price', max_digits=10, decimal_places=2, read_only=True)
    reference_product_image = serializers.SerializerMethodField()

    gemstones = CustomRequestGemstoneSerializer(many=True, read_only=True)
    stones = CustomRequestStoneSerializer(many=True, read_only=True)
    selections = CustomRequestSelectionSerializer(many=True, read_only=True)
    sketches = CustomRequestImageSerializer(many=True, read_only=True)
    messages = NegotiationMessageSerializer(many=True, read_only=True)
    agreed_price_usd = serializers.SerializerMethodField()
    agreed_price_inr = serializers.SerializerMethodField()
    estimated_price_shown_usd = serializers.SerializerMethodField()
    estimated_price_shown_inr = serializers.SerializerMethodField()
    effective_advance_percentage = serializers.SerializerMethodField()
    expires_at = serializers.SerializerMethodField()
    days_remaining_to_expire = serializers.SerializerMethodField()

    order = serializers.SerializerMethodField()

    # Input fields for creation
    draft_sketch_ids = serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False
    )
    stones_data = serializers.JSONField(write_only=True, required=False)
    selections_data = serializers.JSONField(write_only=True, required=False)
    catalog_references_data = serializers.JSONField(write_only=True, required=False)

    class Meta:
        model = CustomRequest
        fields = [
            'id', 'client', 'client_name', 'request_mode', 'category', 'category_name',
            'aesthetic_style', 'aesthetic_style_name', 'metal_alloy',
            'metal_alloy_name', 'metal_swatch_color', 'gemstone_preference_open',
            'ring_size', 'ring_size_standard', 'target_weight_grams', 'budget_range',
            'needed_by_date', 'is_metal_only', 'engraving_text', 'engraving_font',
            'engraving_placement', 'has_logo', 'logo_file', 'special_instructions',
            'delivery_speed', 'delivery_speed_name', 'submission_intent',
            'estimated_price_shown', 'timeline', 'reference_image', 'catalog_references',
            'reference_product', 'reference_product_title', 'reference_product_slug',
            'reference_product_price', 'reference_product_image',
            'voice_recording', 'voice_recording_url', 'description',
            'contact_name', 'contact_phone', 'contact_email', 'status', 'agreed_price',
            'agreed_price_usd', 'agreed_price_inr',
            'advance_payment_percentage', 'effective_advance_percentage', 'agreed_at', 'expires_at', 'days_remaining_to_expire',
            'estimated_price_shown_usd', 'estimated_price_shown_inr',
            'admin_commission_percentage', 'admin_call_notes',
            'client_consent_to_feature',
            'gemstones', 'stones', 'selections', 'sketches', 'messages',
            'draft_sketch_ids', 'stones_data', 'selections_data', 'catalog_references_data', 'order', 'created_at'
        ]
        read_only_fields = ['id', 'client', 'status', 'created_at']

    def get_reference_image(self, obj):
        return resolve_reference_image(obj, self.context.get('request'))

    def get_catalog_references(self, obj):
        return resolve_catalog_references(obj, self.context.get('request'))

    def get_voice_recording_url(self, obj):
        request = self.context.get('request')
        if obj.voice_recording:
            return request.build_absolute_uri(obj.voice_recording.url) if request else obj.voice_recording.url
        return None

    def get_reference_product_image(self, obj):
        if obj.reference_product:
            first_img = obj.reference_product.images.first()
            if first_img and first_img.image:
                request = self.context.get('request')
                return request.build_absolute_uri(first_img.image.url) if request else first_img.image.url
        return None

    def get_order(self, obj):
        if hasattr(obj, 'order') and obj.order:
            if getattr(obj.order, 'is_deleted', False):
                return None
            request = self.context.get('request')
            return ClientOrderSerializer(obj.order, context={'request': request}).data
        return None

    def _to_usd_inr(self, val):
        if val is None:
            return None, None
        f_val = float(val)
        return round(f_val, 2), int(round(f_val * get_usd_to_inr_rate()))

    def get_agreed_price_usd(self, obj):
        return self._to_usd_inr(obj.agreed_price)[0]

    def get_agreed_price_inr(self, obj):
        return self._to_usd_inr(obj.agreed_price)[1]

    def get_estimated_price_shown_usd(self, obj):
        return self._to_usd_inr(obj.estimated_price_shown)[0]

    def get_estimated_price_shown_inr(self, obj):
        return self._to_usd_inr(obj.estimated_price_shown)[1]

    def get_effective_advance_percentage(self, obj):
        return obj.get_effective_advance_percentage()

    def get_expires_at(self, obj):
        if obj.status != CustomRequest.Status.AGREED:
            return None
        from datetime import timedelta
        anchor = obj.agreed_at or obj.created_at
        return (anchor + timedelta(days=30)).isoformat() if anchor else None

    def get_days_remaining_to_expire(self, obj):
        if obj.status != CustomRequest.Status.AGREED:
            return None
        from datetime import timedelta
        from django.utils import timezone
        anchor = obj.agreed_at or obj.created_at
        if not anchor:
            return 30
        delta = (anchor + timedelta(days=30)) - timezone.now()
        return max(0, delta.days + (1 if delta.seconds > 0 and delta.days >= 0 else 0))

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if instance.assigned_staff and getattr(instance.assigned_staff, 'role', None) == 'staff_manager':
            data['admin_commission_percentage'] = '100.00'
            data['staff_payout_price'] = '0.00'
            data['staff_payout_price_usd'] = 0.0
        if is_staff_manager_user(user):
            for f in ['contact_phone', 'contact_email']:
                if f in data:
                    data[f] = ''
            if 'admin_commission_percentage' in data:
                data['admin_commission_percentage'] = None
            if isinstance(data.get('messages'), list):
                for m in data['messages']:
                    if isinstance(m, dict) and m.get('message'):
                        m['message'] = mask_contact_text(m['message'])
            for tf in ['description', 'special_instructions', 'admin_call_notes']:
                if data.get(tf):
                    data[tf] = mask_contact_text(data[tf])
        return data

    def get_client_name(self, obj):
        if obj.client:
            return obj.client.username
        return obj.contact_name or 'Guest'

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if instance.assigned_staff and getattr(instance.assigned_staff, 'role', None) == 'staff_manager':
            data['admin_commission_percentage'] = '100.00'
            data['staff_payout_price'] = '0.00'
            data['staff_payout_price_usd'] = 0.0
        if is_staff_manager_user(user):
            for f in ['contact_phone', 'contact_email']:
                if f in data:
                    data[f] = ''
            if 'admin_commission_percentage' in data:
                data['admin_commission_percentage'] = None
            if isinstance(data.get('messages'), list):
                for m in data['messages']:
                    if isinstance(m, dict) and m.get('message'):
                        m['message'] = mask_contact_text(m['message'])
            for tf in ['description', 'special_instructions', 'admin_call_notes']:
                if data.get(tf):
                    data[tf] = mask_contact_text(data[tf])
        return data

    def get_category_name(self, obj):
        return resolve_custom_request_category(obj)

    def get_metal_alloy_name(self, obj):
        return resolve_custom_request_metal(obj)

    def get_metal_swatch_color(self, obj):
        return resolve_custom_request_swatch(obj)

    def to_internal_value(self, data):
        if hasattr(data, 'copy'):
            data = data.copy()
        elif isinstance(data, dict):
            data = dict(data)

        # Remove status if passed from frontend (status is controlled server-side)
        data.pop('status', None)

        # Normalize request_mode choices (step_by_step, quick)
        raw_mode = str(data.get('request_mode') or '').strip().lower()
        if raw_mode not in ['step_by_step', 'quick']:
            data['request_mode'] = 'step_by_step'

        # Normalize submission_intent choices (quote_only, place_order)
        raw_intent = str(data.get('submission_intent') or '').strip().lower()
        if raw_intent not in ['quote_only', 'place_order']:
            data['submission_intent'] = 'place_order'

        # Map client_name / client_phone / client_email to contact fields
        if data.get('client_name') and not data.get('contact_name'):
            data['contact_name'] = data['client_name']
        if data.get('client_phone') and not data.get('contact_phone'):
            data['contact_phone'] = data['client_phone']
        if data.get('client_email') and not data.get('contact_email'):
            data['contact_email'] = data['client_email']

        # Parse and sanitize needed_by_date into ISO format YYYY-MM-DD
        raw_date = data.get('needed_by_date')
        if raw_date:
            import datetime
            import re
            cleaned_date = None
            if isinstance(raw_date, datetime.date):
                cleaned_date = raw_date.strftime('%Y-%m-%d')
            else:
                str_date = str(raw_date).strip()
                if re.match(r'^\d{4}-\d{2}-\d{2}$', str_date):
                    cleaned_date = str_date
                else:
                    try:
                        from dateutil import parser as date_parser
                        parsed = date_parser.parse(str_date)
                        cleaned_date = parsed.strftime('%Y-%m-%d')
                    except Exception:
                        for fmt in ('%d %b %Y', '%d %B %Y', '%d/%m/%Y', '%d-%m-%Y', '%m/%d/%Y'):
                            try:
                                parsed = datetime.datetime.strptime(str_date, fmt)
                                cleaned_date = parsed.strftime('%Y-%m-%d')
                                break
                            except Exception:
                                pass
            if cleaned_date:
                data['needed_by_date'] = cleaned_date
            else:
                data.pop('needed_by_date', None)

        # Map stones, selected_options, and catalog_references if sent with frontend names
        if data.get('stones') and not data.get('stones_data'):
            data['stones_data'] = data['stones']
        if data.get('selected_options') and not data.get('selections_data'):
            data['selections_data'] = data['selected_options']
        if data.get('catalog_references') and not data.get('catalog_references_data'):
            data['catalog_references_data'] = data['catalog_references']

        # Sanitize reference_product
        ref_p = data.get('reference_product') or data.get('reference_product_id')
        if ref_p:
            try:
                from apps.catalog.models import Product
                ref_id = int(ref_p)
                if Product.objects.filter(id=ref_id).exists():
                    data['reference_product'] = ref_id
                else:
                    data.pop('reference_product', None)
            except (ValueError, TypeError):
                data.pop('reference_product', None)
        else:
            data.pop('reference_product', None)

        # Auto-match metal_alloy from metal_alloy_name if metal_alloy id not given
        if not data.get('metal_alloy') and data.get('metal_alloy_name'):
            ma_str = str(data.get('metal_alloy_name')).strip()
            ma = MetalAlloy.objects.filter(name__iexact=ma_str).first()
            if not ma:
                for item in MetalAlloy.objects.all():
                    if item.name.lower() in ma_str.lower() or ma_str.lower() in item.name.lower():
                        ma = item
                        break
            if not ma:
                swatch = '#CBD5E1'
                lower_ma = ma_str.lower()
                if 'rose' in lower_ma:
                    swatch = '#E0A899'
                elif 'gold' in lower_ma or 'yellow' in lower_ma:
                    swatch = '#F3C544'
                elif 'platinum' in lower_ma or 'white' in lower_ma or 'silver' in lower_ma:
                    swatch = '#E5E7EB'
                ma, _ = MetalAlloy.objects.get_or_create(name=ma_str, defaults={'swatch_color': swatch})
            if ma:
                data['metal_alloy'] = ma.id

        # Auto-match category if category is missing or string
        cat_val = data.get('category') or data.get('category_name')
        if cat_val and not str(cat_val).isdigit():
            from apps.catalog.models import Category
            cat_str = str(cat_val).strip()
            cat_match = (
                Category.objects.filter(slug__iexact=cat_str).first() or
                Category.objects.filter(name__iexact=cat_str).first() or
                Category.objects.filter(slug__iexact=cat_str.replace(' ', '-').replace('&', 'and')).first()
            )
            if not cat_match:
                lower_cat = cat_str.lower()
                for c in Category.objects.all():
                    if c.name.lower() in lower_cat or lower_cat in c.name.lower():
                        cat_match = c
                        break
            if not cat_match:
                from django.utils.text import slugify
                from django.utils import timezone as dj_tz
                cat_match, _ = Category.objects.get_or_create(
                    name=cat_str,
                    defaults={'slug': slugify(cat_str) or f"cat-{int(dj_tz.now().timestamp())}"}
                )
            if cat_match:
                data['category'] = cat_match.id

        if not data.get('category'):
            cat_group = str(data.get('category_group') or '').lower()
            from apps.catalog.models import Category
            if 'ring' in cat_group:
                cat = Category.objects.filter(slug__icontains='ring').first()
                if cat: data['category'] = cat.id
            elif 'pendant' in cat_group or 'necklace' in cat_group:
                cat = Category.objects.filter(slug__icontains='pendant').first() or Category.objects.filter(slug__icontains='necklace').first()
                if cat: data['category'] = cat.id
            elif 'earring' in cat_group:
                cat = Category.objects.filter(slug__icontains='earring').first()
                if cat: data['category'] = cat.id
            elif 'bracelet' in cat_group or 'bangle' in cat_group:
                cat = Category.objects.filter(slug__icontains='bracelet').first()
                if cat: data['category'] = cat.id

        # Sync title into description/special_instructions
        title_val = str(data.get('title') or '').strip()
        if title_val:
            desc = str(data.get('description') or '').strip()
            if title_val not in desc:
                data['description'] = f"[{title_val}]\n{desc}".strip() if desc else title_val

        # Sync description and special_instructions
        if not data.get('description') and data.get('special_instructions'):
            data['description'] = data['special_instructions']
        elif not data.get('special_instructions') and data.get('description'):
            data['special_instructions'] = data['description']

        # Normalize ring_size_standard
        if data.get('ring_size_standard'):
            val = str(data['ring_size_standard']).lower().strip()
            if val in ['in_hk', 'in', 'hk', 'indian']:
                data['ring_size_standard'] = 'in_hk'
            elif val in ['us', 'uk', 'eu', 'mm']:
                data['ring_size_standard'] = val
            else:
                data['ring_size_standard'] = val

        return super().to_internal_value(data)

    def create(self, validated_data):
        draft_sketch_ids = validated_data.pop('draft_sketch_ids', [])
        stones_data = validated_data.pop('stones_data', [])
        selections_data = validated_data.pop('selections_data', [])
        catalog_references_data = validated_data.pop('catalog_references_data', [])

        req = self.context.get('request')
        user = req.user if req and hasattr(req, 'user') else None
        if not validated_data.get('contact_name'):
            if user and user.is_authenticated:
                validated_data['contact_name'] = f"{user.first_name} {user.last_name}".strip() or user.username
            else:
                validated_data['contact_name'] = 'Client'

        if not validated_data.get('contact_phone'):
            if user and user.is_authenticated:
                validated_data['contact_phone'] = getattr(user, 'phone_number', '') or ''

        if not validated_data.get('contact_email'):
            if user and user.is_authenticated:
                validated_data['contact_email'] = getattr(user, 'email', '') or ''

        if catalog_references_data:
            validated_data['catalog_references_data'] = catalog_references_data

        custom_req = CustomRequest.objects.create(**validated_data)

        # Handle uploaded images and CAD files from multipart request
        if req and hasattr(req, 'FILES'):
            uploaded_images = req.FILES.getlist('images') or req.FILES.getlist('sketches')
            for img in uploaded_images:
                try:
                    CustomRequestImage.objects.create(
                        request=custom_req,
                        image=img,
                        is_draft=False
                    )
                except Exception as img_err:
                    print(f"Error saving uploaded image: {img_err}")

            uploaded_cads = req.FILES.getlist('cad_files')
            for cad in uploaded_cads:
                try:
                    CustomRequestImage.objects.create(
                        request=custom_req,
                        image=cad,
                        is_draft=False
                    )
                except Exception as cad_err:
                    print(f"Error saving uploaded CAD file: {cad_err}")

            ref_img = req.FILES.get('reference_image')
            if ref_img:
                try:
                    custom_req.reference_image = ref_img
                    custom_req.save(update_fields=['reference_image'])
                except Exception as ref_err:
                    print(f"Error saving reference_image: {ref_err}")

            voice_file = req.FILES.get('voice_recording') or req.FILES.get('voice_note')
            if voice_file:
                try:
                    custom_req.voice_recording = voice_file
                    custom_req.save(update_fields=['voice_recording'])
                except Exception as voice_err:
                    print(f"Error saving voice_recording: {voice_err}")

        if draft_sketch_ids and isinstance(draft_sketch_ids, list):
            CustomRequestImage.objects.filter(id__in=draft_sketch_ids, is_draft=True).update(
                request=custom_req,
                is_draft=False
            )

        if stones_data and isinstance(stones_data, list):
            for s in stones_data:
                if isinstance(s, dict):
                    CustomRequestStone.objects.create(
                        request=custom_req,
                        stone_type=s.get('stone_type', 'Natural Diamond'),
                        shape=str(s.get('shape', '')),
                        setting_style=str(s.get('setting_style', '')),
                        quantity=int(s.get('quantity', 1)),
                        size_value=str(s.get('size_value', '')),
                        size_unit=s.get('size_unit', 'carat'),
                        color=str(s.get('color', '')),
                        clarity=str(s.get('clarity', '')),
                        is_center_stone=bool(s.get('is_center_stone', False))
                    )

        if selections_data and isinstance(selections_data, list):
            for sel in selections_data:
                if isinstance(sel, dict):
                    group_id = sel.get('group') or sel.get('group_id') or sel.get('option_group') or sel.get('group_key')
                    value_id = sel.get('value') or sel.get('value_id') or sel.get('option_value')
                    value_label = sel.get('value_label') or sel.get('label') or ''
                    other_text = sel.get('other_text', '') or value_label
                    if group_id:
                        group_obj = (
                            OptionGroup.objects.filter(id=group_id).first()
                            if str(group_id).isdigit() else None
                        ) or OptionGroup.objects.filter(key=str(group_id)).first() or OptionGroup.objects.filter(label__iexact=str(group_id)).first()

                        if group_obj:
                            val_obj = None
                            if value_id and str(value_id).isdigit():
                                val_obj = OptionValue.objects.filter(id=int(value_id), group=group_obj).first()
                            if not val_obj and value_label:
                                val_obj = OptionValue.objects.filter(group=group_obj, label__iexact=str(value_label).strip()).first()
                            if not val_obj and value_id:
                                val_obj = OptionValue.objects.filter(group=group_obj, label__iexact=str(value_id).strip()).first()

                            final_label = val_obj.label if val_obj else (value_label or str(other_text or ''))
                            CustomRequestSelection.objects.create(
                                request=custom_req,
                                group=group_obj,
                                value=val_obj,
                                other_text=final_label
                            )

        return custom_req

    def update(self, instance, validated_data):
        draft_sketch_ids = validated_data.pop('draft_sketch_ids', None)
        stones_data = validated_data.pop('stones_data', None)
        selections_data = validated_data.pop('selections_data', None)
        catalog_references_data = validated_data.pop('catalog_references_data', None)

        if catalog_references_data is not None:
            validated_data['catalog_references_data'] = catalog_references_data

        instance = super().update(instance, validated_data)

        req = self.context.get('request')
        if req and hasattr(req, 'FILES'):
            uploaded_images = req.FILES.getlist('images') or req.FILES.getlist('sketches')
            for img in uploaded_images:
                try:
                    CustomRequestImage.objects.create(
                        request=instance,
                        image=img,
                        is_draft=False
                    )
                except Exception as img_err:
                    print(f"Error saving uploaded image on update: {img_err}")

            uploaded_cads = req.FILES.getlist('cad_files')
            for cad in uploaded_cads:
                try:
                    CustomRequestImage.objects.create(
                        request=instance,
                        image=cad,
                        is_draft=False
                    )
                except Exception as cad_err:
                    print(f"Error saving uploaded CAD file on update: {cad_err}")

            ref_img = req.FILES.get('reference_image')
            if ref_img:
                try:
                    instance.reference_image = ref_img
                    instance.save(update_fields=['reference_image'])
                except Exception as ref_err:
                    print(f"Error saving reference_image on update: {ref_err}")

            voice_file = req.FILES.get('voice_recording') or req.FILES.get('voice_note')
            if voice_file:
                try:
                    instance.voice_recording = voice_file
                    instance.save(update_fields=['voice_recording'])
                except Exception as voice_err:
                    print(f"Error saving voice_recording on update: {voice_err}")

        if draft_sketch_ids and isinstance(draft_sketch_ids, list):
            CustomRequestImage.objects.filter(id__in=draft_sketch_ids, is_draft=True).update(
                request=instance,
                is_draft=False
            )

        if stones_data is not None and isinstance(stones_data, list):
            instance.stones.all().delete()
            for s in stones_data:
                if isinstance(s, dict):
                    CustomRequestStone.objects.create(
                        request=instance,
                        stone_type=s.get('stone_type', 'Natural Diamond'),
                        shape=str(s.get('shape', '')),
                        setting_style=str(s.get('setting_style', '')),
                        quantity=int(s.get('quantity', 1)),
                        size_value=str(s.get('size_value', '')),
                        size_unit=s.get('size_unit', 'carat'),
                        color=str(s.get('color', '')),
                        clarity=str(s.get('clarity', '')),
                        is_center_stone=bool(s.get('is_center_stone', False))
                    )

        if selections_data is not None and isinstance(selections_data, list):
            instance.selections.all().delete()
            for sel in selections_data:
                if isinstance(sel, dict):
                    group_id = sel.get('group') or sel.get('group_id') or sel.get('option_group') or sel.get('group_key')
                    value_id = sel.get('value') or sel.get('value_id') or sel.get('option_value')
                    value_label = sel.get('value_label') or sel.get('label') or ''
                    other_text = sel.get('other_text', '') or value_label
                    if group_id:
                        group_obj = (
                            OptionGroup.objects.filter(id=group_id).first()
                            if str(group_id).isdigit() else None
                        ) or OptionGroup.objects.filter(key=str(group_id)).first() or OptionGroup.objects.filter(label__iexact=str(group_id)).first()

                        if group_obj:
                            val_obj = None
                            if value_id and str(value_id).isdigit():
                                val_obj = OptionValue.objects.filter(id=int(value_id), group=group_obj).first()
                            if not val_obj and value_label:
                                val_obj = OptionValue.objects.filter(group=group_obj, label__iexact=str(value_label).strip()).first()
                            if not val_obj and value_id:
                                val_obj = OptionValue.objects.filter(group=group_obj, label__iexact=str(value_id).strip()).first()

                            final_label = val_obj.label if val_obj else (value_label or str(other_text or ''))
                            CustomRequestSelection.objects.create(
                                request=instance,
                                group=group_obj,
                                value=val_obj,
                                other_text=final_label
                            )

        return instance


# NON-CIRCULAR SUMMARY SERIALIZER FOR EMBEDDING INSIDE ORDERS
class OrderCustomRequestSummarySerializer(serializers.ModelSerializer):
    client_name = serializers.SerializerMethodField()
    category_name = serializers.SerializerMethodField()
    aesthetic_style_name = serializers.CharField(source='aesthetic_style.name', read_only=True)
    metal_alloy_name = serializers.SerializerMethodField()
    metal_swatch_color = serializers.SerializerMethodField()
    delivery_speed_name = serializers.CharField(source='delivery_speed.label', read_only=True)
    reference_image = serializers.SerializerMethodField()
    catalog_references = serializers.SerializerMethodField()
    voice_recording_url = serializers.SerializerMethodField()
    reference_product_title = serializers.CharField(source='reference_product.title', read_only=True)
    reference_product_slug = serializers.CharField(source='reference_product.slug', read_only=True)
    reference_product_price = serializers.DecimalField(source='reference_product.price', max_digits=10, decimal_places=2, read_only=True)
    reference_product_image = serializers.SerializerMethodField()

    gemstones = CustomRequestGemstoneSerializer(many=True, read_only=True)
    stones = CustomRequestStoneSerializer(many=True, read_only=True)
    selections = CustomRequestSelectionSerializer(many=True, read_only=True)
    sketches = CustomRequestImageSerializer(many=True, read_only=True)
    messages = NegotiationMessageSerializer(many=True, read_only=True)
    agreed_price_usd = serializers.SerializerMethodField()
    agreed_price_inr = serializers.SerializerMethodField()
    estimated_price_shown_usd = serializers.SerializerMethodField()
    estimated_price_shown_inr = serializers.SerializerMethodField()
    effective_advance_percentage = serializers.SerializerMethodField()
    expires_at = serializers.SerializerMethodField()
    days_remaining_to_expire = serializers.SerializerMethodField()

    class Meta:
        model = CustomRequest
        fields = [
            'id', 'client', 'client_name', 'request_mode', 'category', 'category_name',
            'aesthetic_style', 'aesthetic_style_name', 'metal_alloy',
            'metal_alloy_name', 'metal_swatch_color', 'gemstone_preference_open',
            'ring_size', 'ring_size_standard', 'target_weight_grams', 'budget_range',
            'needed_by_date', 'is_metal_only', 'engraving_text', 'engraving_font',
            'engraving_placement', 'has_logo', 'logo_file', 'special_instructions',
            'delivery_speed', 'delivery_speed_name', 'submission_intent',
            'estimated_price_shown', 'timeline', 'reference_image', 'catalog_references',
            'reference_product', 'reference_product_title', 'reference_product_slug',
            'reference_product_price', 'reference_product_image',
            'voice_recording', 'voice_recording_url', 'description',
            'contact_name', 'contact_phone', 'contact_email', 'status', 'agreed_price',
            'agreed_price_usd', 'agreed_price_inr',
            'advance_payment_percentage', 'effective_advance_percentage', 'agreed_at', 'expires_at', 'days_remaining_to_expire',
            'estimated_price_shown_usd', 'estimated_price_shown_inr',
            'admin_commission_percentage', 'admin_call_notes', 'client_consent_to_feature',
            'gemstones', 'stones', 'selections', 'sketches', 'messages', 'created_at'
        ]

    def get_reference_image(self, obj):
        return resolve_reference_image(obj, self.context.get('request'))

    def get_catalog_references(self, obj):
        return resolve_catalog_references(obj, self.context.get('request'))

    def get_voice_recording_url(self, obj):
        request = self.context.get('request')
        if obj.voice_recording:
            return request.build_absolute_uri(obj.voice_recording.url) if request else obj.voice_recording.url
        return None

    def get_reference_product_image(self, obj):
        if obj.reference_product:
            first_img = obj.reference_product.images.first()
            if first_img and first_img.image:
                request = self.context.get('request')
                return request.build_absolute_uri(first_img.image.url) if request else first_img.image.url
        return None

    def get_client_name(self, obj):
        if obj.client:
            return obj.client.username
        return obj.contact_name or 'Guest'

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if instance.assigned_staff and getattr(instance.assigned_staff, 'role', None) == 'staff_manager':
            data['admin_commission_percentage'] = '100.00'
            data['staff_payout_price'] = '0.00'
            data['staff_payout_price_usd'] = 0.0
        if is_staff_manager_user(user):
            for f in ['contact_phone', 'contact_email']:
                if f in data:
                    data[f] = ''
            if 'admin_commission_percentage' in data:
                data['admin_commission_percentage'] = None
            if isinstance(data.get('messages'), list):
                for m in data['messages']:
                    if isinstance(m, dict) and m.get('message'):
                        m['message'] = mask_contact_text(m['message'])
            for tf in ['description', 'special_instructions', 'admin_call_notes']:
                if data.get(tf):
                    data[tf] = mask_contact_text(data[tf])
        return data

    def get_category_name(self, obj):
        return resolve_custom_request_category(obj)

    def get_metal_alloy_name(self, obj):
        return resolve_custom_request_metal(obj)

    def get_metal_swatch_color(self, obj):
        return resolve_custom_request_swatch(obj)

    def _to_usd_inr(self, val):
        if val is None:
            return None, None
        f_val = float(val)
        return round(f_val, 2), int(round(f_val * get_usd_to_inr_rate()))

    def get_agreed_price_usd(self, obj):
        return self._to_usd_inr(obj.agreed_price)[0]

    def get_agreed_price_inr(self, obj):
        return self._to_usd_inr(obj.agreed_price)[1]

    def get_estimated_price_shown_usd(self, obj):
        return self._to_usd_inr(obj.estimated_price_shown)[0]

    def get_estimated_price_shown_inr(self, obj):
        return self._to_usd_inr(obj.estimated_price_shown)[1]

    def get_effective_advance_percentage(self, obj):
        return obj.get_effective_advance_percentage()

    def get_expires_at(self, obj):
        if obj.status != CustomRequest.Status.AGREED:
            return None
        from datetime import timedelta
        anchor = obj.agreed_at or obj.created_at
        return (anchor + timedelta(days=30)).isoformat() if anchor else None

    def get_days_remaining_to_expire(self, obj):
        if obj.status != CustomRequest.Status.AGREED:
            return None
        from datetime import timedelta
        from django.utils import timezone
        anchor = obj.agreed_at or obj.created_at
        if not anchor:
            return 30
        delta = (anchor + timedelta(days=30)) - timezone.now()
        return max(0, delta.days + (1 if delta.seconds > 0 and delta.days >= 0 else 0))

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if is_staff_manager_user(user):
            for f in ['contact_phone', 'contact_email', 'budget_range']:
                if f in data:
                    data[f] = ''
            for f in [
                'estimated_price_shown', 'estimated_price_shown_usd', 'estimated_price_shown_inr',
                'agreed_price', 'agreed_price_usd', 'agreed_price_inr',
                'reference_product_price', 'advance_payment_percentage',
                'effective_advance_percentage', 'admin_commission_percentage',
            ]:
                if f in data:
                    data[f] = None
            data['messages'] = []
            for tf in ['description', 'special_instructions', 'admin_call_notes']:
                if data.get(tf):
                    data[tf] = mask_contact_text(data[tf])
        return data


def sanitize_staff_text(text):
    if not text:
        return ''
    import re
    # Remove Customer / Client Details blocks
    cleaned = re.sub(r'(?i)(?:👤\s*)?(?:Customer|Client)\s*Details:[\s\S]*?(?=(?:💍|📁|✨|📎|🎙️|🛠️|📝|📅|Please confirm|\n\n[^\n•]+:|$))', '', text)
    # Remove PII lines (Name, Phone, WhatsApp, Email, Address, etc.)
    cleaned = re.sub(r'(?im)^(?:\s*[•\-*]\s*)?(?:Name|Full Name|Customer Name|Client Name|Contact Name|Contact|WhatsApp|WhatsApp\s*/\s*Phone|Phone|Phone Number|Mobile|Cell|Tel|Email|Email Address|Address|City|Country|Pincode):\s*[^\n\r]*$', '', cleaned)
    # Remove inline PII pairs
    cleaned = re.sub(r'(?im)(?:^|\s)(?:Name|Client Name|Customer Name|Contact Name|Contact|WhatsApp|Phone|Mobile|Cell|Email|Email Address):\s*[^\n\r,;]+', '', cleaned)
    # Strip any loose email addresses
    cleaned = re.sub(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b', '', cleaned)
    # Strip formal order headers
    cleaned = re.sub(r'(?i)(?:💎\s*(?:NEW\s+CUSTOM\s+CAD\s+DESIGN\s+ORDER|CAD\s+FILE\s+MODIFICATION\s+ORDER)[^\n]*💎)', '', cleaned)
    # Strip greetings mentioning customer name
    cleaned = re.sub(r'(?i)Dear\s+[^\n,]+,', 'Hello,', cleaned)
    # Collapse excess blank lines
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned).strip()
    return cleaned


# STAFF-SAFE CUSTOM REQUEST SERIALIZER (Shows full technical CAD specifications without client PII or pricing)
class StaffCustomRequestSerializer(serializers.ModelSerializer):
    category_name = serializers.SerializerMethodField()
    aesthetic_style_name = serializers.CharField(source='aesthetic_style.name', read_only=True, default='')
    metal_alloy_name = serializers.SerializerMethodField()
    metal_swatch_color = serializers.SerializerMethodField()
    reference_image = serializers.SerializerMethodField()
    catalog_references = serializers.SerializerMethodField()
    gemstones = CustomRequestGemstoneSerializer(many=True, read_only=True)
    stones = CustomRequestStoneSerializer(many=True, read_only=True)
    selections = CustomRequestSelectionSerializer(many=True, read_only=True)
    sketches = CustomRequestImageSerializer(many=True, read_only=True)
    description = serializers.SerializerMethodField()
    special_instructions = serializers.SerializerMethodField()

    class Meta:
        model = CustomRequest
        fields = [
            'id', 'category_name', 'aesthetic_style_name', 'metal_alloy_name',
            'metal_swatch_color', 'gemstone_preference_open', 'timeline',
            'ring_size', 'ring_size_standard', 'target_weight_grams', 'is_metal_only',
            'engraving_text', 'engraving_font', 'engraving_placement', 'has_logo', 'logo_file',
            'special_instructions', 'description', 'needed_by_date',
            'budget_range', 'client_consent_to_feature',
            'reference_image', 'catalog_references',
            'gemstones', 'stones', 'selections', 'sketches', 'created_at'
        ]

    def get_reference_image(self, obj):
        return resolve_reference_image(obj, self.context.get('request'))

    def get_catalog_references(self, obj):
        return resolve_catalog_references(obj, self.context.get('request'))

    def get_description(self, obj):
        return sanitize_staff_text(obj.description)

    def get_special_instructions(self, obj):
        return sanitize_staff_text(obj.special_instructions)

    def get_category_name(self, obj):
        return resolve_custom_request_category(obj)

    def get_metal_alloy_name(self, obj):
        return resolve_custom_request_metal(obj)

    def get_metal_swatch_color(self, obj):
        return resolve_custom_request_swatch(obj)

    def _to_usd_inr(self, val):
        if val is None:
            return None, None
        f_val = float(val)
        return round(f_val, 2), int(round(f_val * get_usd_to_inr_rate()))

    def get_agreed_price_usd(self, obj):
        return self._to_usd_inr(obj.agreed_price)[0]

    def get_agreed_price_inr(self, obj):
        return self._to_usd_inr(obj.agreed_price)[1]

    def get_estimated_price_shown_usd(self, obj):
        return self._to_usd_inr(obj.estimated_price_shown)[0]

    def get_estimated_price_shown_inr(self, obj):
        return self._to_usd_inr(obj.estimated_price_shown)[1]


class OrderMilestoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderMilestone
        fields = ['id', 'stage', 'reached_at']
        read_only_fields = ['id', 'reached_at']


class OrderDeliverableSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()
    filename = serializers.SerializerMethodField()
    file_size = serializers.SerializerMethodField()

    class Meta:
        model = OrderDeliverable
        fields = ['id', 'version', 'file_type', 'file', 'file_url', 'filename', 'file_size', 'storage_provider', 'drive_file_id', 'uploaded_at']
        read_only_fields = ['id', 'version', 'file_url', 'filename', 'file_size', 'storage_provider', 'drive_file_id', 'uploaded_at']

    def get_file_url(self, obj):
        request = self.context.get('request')
        if not obj.file and not obj.drive_file_id:
            return None
        user = getattr(request, 'user', None)
        # Provide direct admin/staff download endpoint
        if user and (getattr(user, 'is_staff', False) or getattr(user, 'role', '') in ['admin', 'staff']):
            url = f"/api/orders/{obj.order_id}/deliverables/{obj.id}/download/"
            if request:
                auth_header = request.headers.get('Authorization', '')
                if auth_header.startswith('Bearer '):
                    token = auth_header.split('Bearer ')[1].strip()
                    if token:
                        url += f"?token={token}"
                return request.build_absolute_uri(url)
            return url
        return None

    def get_filename(self, obj):
        if obj.original_filename:
            return obj.original_filename
        if obj.file:
            import os, re
            raw_name = os.path.basename(obj.file.name)
            cleaned = re.sub(rf"^ord_{obj.order_id}_(v\d+_)?({obj.file_type}_)?", "", raw_name)
            return cleaned or raw_name
        return f"Order_{obj.order_id}_{obj.file_type}"

    def get_file_size(self, obj):
        size_bytes = obj.file_size_bytes
        if not size_bytes and obj.file:
            try:
                from apps.catalog.models import protected_cad_storage
                if protected_cad_storage.exists(obj.file.name):
                    size_bytes = protected_cad_storage.size(obj.file.name)
                else:
                    size_bytes = obj.file.size
            except Exception:
                pass
        if size_bytes:
            if size_bytes < 1024:
                return f"{size_bytes} B"
            elif size_bytes < 1024 * 1024:
                return f"{round(size_bytes / 1024, 1)} KB"
            else:
                return f"{round(size_bytes / (1024 * 1024), 1)} MB"
        return ""


class RevisionRequestSerializer(serializers.ModelSerializer):
    client_name = serializers.SerializerMethodField()
    client_email = serializers.CharField(source='client.email', read_only=True)
    voice_note_url = serializers.SerializerMethodField()
    reference_image_url = serializers.SerializerMethodField()
    addressed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = RevisionRequest
        fields = [
            'id', 'order', 'deliverable_version', 'revision_number',
            'client', 'client_name', 'client_email',
            'comment', 'voice_note', 'voice_note_url',
            'reference_image', 'reference_image_url',
            'is_paid', 'fee_charged', 'status',
            'created_at', 'addressed_at', 'addressed_by', 'addressed_by_name'
        ]
        read_only_fields = [
            'id', 'order', 'deliverable_version', 'revision_number',
            'client', 'client_name', 'client_email',
            'voice_note_url', 'reference_image_url', 'addressed_by_name',
            'created_at', 'addressed_at', 'addressed_by'
        ]

    def get_client_name(self, obj):
        return obj.client.get_full_name() or obj.client.username if obj.client else 'Client'

    def get_voice_note_url(self, obj):
        request = self.context.get('request')
        if obj.voice_note:
            try:
                return request.build_absolute_uri(obj.voice_note.url) if request else obj.voice_note.url
            except Exception:
                return None
        return None

    def get_reference_image_url(self, obj):
        request = self.context.get('request')
        if obj.reference_image:
            try:
                return request.build_absolute_uri(obj.reference_image.url) if request else obj.reference_image.url
            except Exception:
                return None
        return None

    def get_addressed_by_name(self, obj):
        if obj.addressed_by:
            return obj.addressed_by.get_full_name() or obj.addressed_by.username
        return None


# STAFF-SAFE REVISION REQUEST SERIALIZER (Shows technical comment and references without client contact info)
class StaffRevisionRequestSerializer(serializers.ModelSerializer):
    voice_note_url = serializers.SerializerMethodField()
    reference_image_url = serializers.SerializerMethodField()
    addressed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = RevisionRequest
        fields = [
            'id', 'order', 'deliverable_version', 'revision_number',
            'comment', 'voice_note', 'voice_note_url',
            'reference_image', 'reference_image_url',
            'status', 'created_at', 'addressed_at', 'addressed_by_name'
        ]
        read_only_fields = [
            'id', 'order', 'deliverable_version', 'revision_number',
            'voice_note_url', 'reference_image_url', 'addressed_by_name',
            'created_at', 'addressed_at'
        ]

    def get_voice_note_url(self, obj):
        request = self.context.get('request')
        if obj.voice_note:
            try:
                return request.build_absolute_uri(obj.voice_note.url) if request else obj.voice_note.url
            except Exception:
                return None
        return None

    def get_reference_image_url(self, obj):
        request = self.context.get('request')
        if obj.reference_image:
            try:
                return request.build_absolute_uri(obj.reference_image.url) if request else obj.reference_image.url
            except Exception:
                return None
        return None

    def get_addressed_by_name(self, obj):
        if obj.addressed_by:
            return obj.addressed_by.get_full_name() or obj.addressed_by.username
        return None


# STAFF-SAFE FILE EDIT REQUEST SERIALIZER (Shows technical file specs & download url without client PII or financial breakdown)
class StaffFileEditRequestSerializer(serializers.ModelSerializer):
    modification_types = serializers.SerializerMethodField()
    modification_type_labels = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()
    original_file_url = serializers.SerializerMethodField()
    reference_image = serializers.SerializerMethodField()
    voice_note = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()

    class Meta:
        model = FileEditRequest
        fields = [
            'id',
            'original_file', 'original_file_url', 'download_url',
            'original_file_name', 'original_file_format', 'file_size_bytes',
            'storage_provider', 'drive_file_id', 'drive_web_view_link',
            'modification_types', 'modification_type_labels',
            'target_weight_grams', 'target_stone_size', 'description',
            'reference_image', 'voice_note', 'admin_notes', 'created_at'
        ]

    def get_description(self, obj):
        return sanitize_staff_text(obj.description)

    def get_modification_types(self, obj):
        return [{'id': m.id, 'key': m.key, 'label': m.label, 'description': m.description} for m in obj.modification_types.all()]

    def get_modification_type_labels(self, obj):
        return [m.label for m in obj.modification_types.all()]

    def get_download_url(self, obj):
        request = self.context.get('request')
        url = f"/api/file-edits/requests/{obj.id}/download/"
        if request:
            auth_header = request.headers.get('Authorization', '')
            if auth_header.startswith('Bearer '):
                token = auth_header.split('Bearer ')[1].strip()
                if token:
                    url += f"?token={token}"
            return request.build_absolute_uri(url)
        return url

    def get_original_file_url(self, obj):
        return self.get_download_url(obj)

    def get_reference_image(self, obj):
        request = self.context.get('request')
        if obj.reference_image:
            try:
                return request.build_absolute_uri(obj.reference_image.url) if request else obj.reference_image.url
            except Exception:
                return None
        return None

    def get_voice_note(self, obj):
        request = self.context.get('request')
        if obj.voice_note:
            try:
                return request.build_absolute_uri(obj.voice_note.url) if request else obj.voice_note.url
            except Exception:
                return None
        return None


# STAFF-SAFE ORDER SERIALIZER (Shows Staff Payout Price = Total Price - Admin Commission)
def resolve_order_preview_image(obj, request=None):
    """Return the latest render deliverable URL (newest version/upload), falling back to obj.preview_image."""
    latest_render = (
        obj.deliverables.filter(file_type='render')
        .order_by('-version', '-uploaded_at', '-id')
        .first()
    )
    if latest_render:
        if latest_render.file:
            return request.build_absolute_uri(latest_render.file.url) if request else latest_render.file.url
        if latest_render.drive_file_id:
            url = OrderDeliverableSerializer(latest_render, context={'request': request}).get_file_url(latest_render)
            if url:
                return url
    if obj.preview_image:
        return request.build_absolute_uri(obj.preview_image.url) if request else obj.preview_image.url
    return None


class StaffOrderSerializer(serializers.ModelSerializer):
    custom_request = StaffCustomRequestSerializer(read_only=True)
    file_edit_request = StaffFileEditRequestSerializer(read_only=True)
    is_file_edit = serializers.SerializerMethodField()
    deliverables = OrderDeliverableSerializer(many=True, read_only=True)
    milestones = OrderMilestoneSerializer(many=True, read_only=True)
    revision_requests = StaffRevisionRequestSerializer(many=True, read_only=True)
    preview_image = serializers.SerializerMethodField()
    staff_payout_price = serializers.SerializerMethodField()
    staff_payout_price_usd = serializers.SerializerMethodField()
    payout_price = serializers.SerializerMethodField()
    customer_approved = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'order_type', 'current_version', 'custom_request', 'file_edit_request',
            'is_file_edit', 'status', 'quality_approved', 'balance_paid', 'customer_approved',
            'deadline_hours', 'due_at', 'is_overdue', 'assigned_at', 'handed_over_at',
            'unassigned_since', 'preview_image', 'admin_review_notes',
            'milestones', 'deliverables', 'revision_requests', 'created_at',
            'admin_commission_percentage', 'staff_payout_price', 'staff_payout_price_usd', 'payout_price', 'currency'
        ]

    def get_customer_approved(self, obj):
        return obj.milestones.filter(stage__icontains='Approved by Client').exists()

    def get_is_file_edit(self, obj):
        return obj.order_type == Order.OrderType.FILE_EDIT or bool(obj.file_edit_request_id or getattr(obj, 'file_edit_source', None))

    def get_preview_image(self, obj):
        return resolve_order_preview_image(obj, self.context.get('request'))

    def get_staff_payout_price(self, obj):
        curr = getattr(obj, 'currency', 'INR') or 'INR'
        raw = 0.0
        if obj.staff_payout_price is not None and float(obj.staff_payout_price) > 0:
            raw = float(obj.staff_payout_price)
        elif obj.total_price is not None and float(obj.total_price) > 0:
            pct = float(obj.admin_commission_percentage if obj.admin_commission_percentage is not None else 20.00)
            raw = float(obj.total_price) * max(0.0, (100.0 - pct) / 100.0)

        # If raw is <= 500 or curr is 'USD', this is already in USD!
        if curr == 'USD' or raw <= 500:
            return round(raw, 2)
        return round(raw / get_usd_to_inr_rate(), 2)

    def get_staff_payout_price_usd(self, obj):
        return self.get_staff_payout_price(obj)

    def get_payout_price(self, obj):
        return self.get_staff_payout_price(obj)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if instance.assigned_staff and getattr(instance.assigned_staff, 'role', None) == 'staff_manager':
            data['admin_commission_percentage'] = '100.00'
            data['staff_payout_price'] = '0.00'
            data['staff_payout_price_usd'] = 0.0
        if is_staff_manager_user(user):
            for pf in ['staff_payout_price', 'staff_payout_price_usd', 'payout_price', 'admin_commission_percentage']:
                if pf in data:
                    data[pf] = None
        return data


# FULL ADMIN ORDER SERIALIZER
class AdminOrderSerializer(serializers.ModelSerializer):
    client = UserSerializer(read_only=True)
    assigned_staff = UserSerializer(read_only=True)
    product = ProductListSerializer(read_only=True)
    custom_request = OrderCustomRequestSummarySerializer(read_only=True)
    file_edit_request = StaffFileEditRequestSerializer(read_only=True)
    is_file_edit = serializers.SerializerMethodField()
    milestones = OrderMilestoneSerializer(many=True, read_only=True)
    payment_stages = OrderPaymentStageSerializer(many=True, read_only=True)
    deliverables = OrderDeliverableSerializer(many=True, read_only=True)
    revision_requests = RevisionRequestSerializer(many=True, read_only=True)
    preview_image = serializers.SerializerMethodField()
    is_fully_paid = serializers.SerializerMethodField()
    customer_approved = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    remaining_amount = serializers.SerializerMethodField()
    paid_percentage = serializers.SerializerMethodField()
    paid_stages_count = serializers.SerializerMethodField()
    total_stages_count = serializers.SerializerMethodField()
    admin_commission_amount = serializers.SerializerMethodField()
    currency = serializers.CharField(read_only=True)
    total_price_usd = serializers.SerializerMethodField()
    staff_payout_price_usd = serializers.SerializerMethodField()
    paid_amount_usd = serializers.SerializerMethodField()
    remaining_amount_usd = serializers.SerializerMethodField()
    admin_commission_amount_usd = serializers.SerializerMethodField()
    advance_amount_usd = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'client', 'order_type', 'current_version', 'product', 'custom_request',
            'file_edit_request', 'is_file_edit',
            'assigned_staff', 'total_price', 'currency', 'total_price_usd',
            'admin_commission_percentage', 'staff_payout_price', 'staff_payout_price_usd',
            'admin_commission_amount', 'admin_commission_amount_usd',
            'advance_amount', 'advance_amount_usd', 'advance_paid',
            'balance_paid', 'status', 'deadline_hours', 'due_at', 'is_overdue',
            'warning_50_sent', 'warning_80_sent', 'preview_image',
            'admin_review_notes', 'admin_call_notes', 'quality_approved', 'settlement_status',
            'download_enabled_by_admin', 'download_count', 'is_fully_paid', 'customer_approved',
            'paid_amount', 'paid_amount_usd', 'remaining_amount', 'remaining_amount_usd',
            'paid_percentage', 'paid_stages_count', 'total_stages_count',
            'unassigned_since', 'assigned_at', 'handed_over_at',
            'milestones', 'payment_stages', 'deliverables', 'revision_requests', 'created_at',
            'is_deleted', 'deleted_at'
        ]

    def get_customer_approved(self, obj):
        return obj.milestones.filter(stage__icontains='Approved by Client').exists()

    def _convert_to_usd(self, val, obj):
        if val is None:
            return 0.0
        f_val = float(val)
        curr = getattr(obj, 'currency', 'INR') or 'INR'
        if curr == 'USD' or f_val <= 500:
            return round(f_val, 2)
        return round(f_val / get_usd_to_inr_rate(), 2)

    def get_total_price_usd(self, obj):
        return self._convert_to_usd(obj.total_price, obj)

    def get_staff_payout_price_usd(self, obj):
        if obj.assigned_staff and getattr(obj.assigned_staff, 'role', None) == 'staff_manager':
            return 0.0
        if obj.staff_payout_price is not None:
            return self._convert_to_usd(obj.staff_payout_price, obj)
        if obj.total_price is not None:
            pct = float(obj.admin_commission_percentage if obj.admin_commission_percentage is not None else 20.00)
            raw = float(obj.total_price) * max(0.0, (100.0 - pct) / 100.0)
            return self._convert_to_usd(raw, obj)
        return 0.0

    def get_admin_commission_amount_usd(self, obj):
        return self._convert_to_usd(self.get_admin_commission_amount(obj), obj)

    def get_advance_amount_usd(self, obj):
        return self._convert_to_usd(obj.advance_amount, obj)

    def get_paid_amount_usd(self, obj):
        return self._convert_to_usd(self.get_paid_amount(obj), obj)

    def get_remaining_amount_usd(self, obj):
        return self._convert_to_usd(self.get_remaining_amount(obj), obj)

    def get_is_file_edit(self, obj):
        return obj.order_type == Order.OrderType.FILE_EDIT or bool(obj.file_edit_request_id or getattr(obj, 'file_edit_source', None))

    def get_admin_commission_amount(self, obj):
        if obj.assigned_staff and getattr(obj.assigned_staff, 'role', None) == 'staff_manager':
            return round(float(obj.total_price or 0), 2)
        if obj.total_price is not None:
            pct = float(obj.admin_commission_percentage if obj.admin_commission_percentage is not None else 20.00)
            return round(float(obj.total_price) * (pct / 100.0), 2)
        return 0.0

    def get_preview_image(self, obj):
        return resolve_order_preview_image(obj, self.context.get('request'))

    def get_paid_amount(self, obj):
        stages = obj.payment_stages.all()
        if stages.exists():
            return float(sum(s.amount for s in stages if s.status == 'paid'))
        if obj.balance_paid or obj.status == Order.Status.COMPLETED:
            return float(obj.total_price or 0)
        if obj.advance_paid:
            return float(obj.advance_amount or 0)
        return 0.0

    def get_remaining_amount(self, obj):
        paid = self.get_paid_amount(obj)
        total = float(obj.total_price or 0)
        return max(0.0, round(total - paid, 2))

    def get_paid_percentage(self, obj):
        total = float(obj.total_price or 0)
        if total <= 0:
            return 0
        paid = self.get_paid_amount(obj)
        return min(100, round((paid / total) * 100))

    def get_paid_stages_count(self, obj):
        stages = obj.payment_stages.all()
        if stages.exists():
            return stages.filter(status='paid').count()
        return 1 if (obj.balance_paid or obj.status == Order.Status.COMPLETED) else (1 if obj.advance_paid else 0)

    def get_total_stages_count(self, obj):
        stages = obj.payment_stages.all()
        if stages.exists():
            return stages.count()
        return 1

    def get_is_fully_paid(self, obj):
        stages = obj.payment_stages.all()
        if stages.exists():
            return all(s.status == 'paid' for s in stages)
        return bool(obj.balance_paid or obj.status == Order.Status.COMPLETED)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if instance.assigned_staff and getattr(instance.assigned_staff, 'role', None) == 'staff_manager':
            data['admin_commission_percentage'] = '100.00'
            data['staff_payout_price'] = '0.00'
            data['staff_payout_price_usd'] = 0.0
        if is_staff_manager_user(user):
            if isinstance(data.get('client'), dict):
                data['client'] = {
                    'id': data['client'].get('id'),
                    'username': data['client'].get('username', ''),
                    'first_name': data['client'].get('first_name', ''),
                    'last_name': data['client'].get('last_name', ''),
                    'email': '',
                    'phone_number': '',
                    'profile_photo': None,
                    'role': 'client',
                }
            for pf in [
                'staff_payout_price', 'staff_payout_price_usd',
                'admin_commission_percentage', 'admin_commission_amount', 'admin_commission_amount_usd',
            ]:
                if pf in data:
                    data[pf] = None
            if data.get('admin_call_notes'):
                data['admin_call_notes'] = mask_contact_text(data['admin_call_notes'])
            if isinstance(data.get('file_edit_request'), dict):
                for tf in ['description', 'admin_notes']:
                    if data['file_edit_request'].get(tf):
                        data['file_edit_request'][tf] = mask_contact_text(data['file_edit_request'][tf])
        return data



# CLIENT ORDER SERIALIZER (Shows preview image ONLY when status="preview_ready" or higher)
class ClientOrderSerializer(serializers.ModelSerializer):
    assigned_staff = UserSerializer(read_only=True)
    custom_request = OrderCustomRequestSummarySerializer(read_only=True)
    file_edit_request = StaffFileEditRequestSerializer(read_only=True)
    is_file_edit = serializers.SerializerMethodField()
    payment_stages = OrderPaymentStageSerializer(many=True, read_only=True)
    deliverables = serializers.SerializerMethodField()
    preview_image = serializers.SerializerMethodField()
    milestones = OrderMilestoneSerializer(many=True, read_only=True)
    revision_requests = RevisionRequestSerializer(many=True, read_only=True)
    revision_policy = serializers.SerializerMethodField()
    is_fully_paid = serializers.SerializerMethodField()
    customer_approved = serializers.SerializerMethodField()
    can_download = serializers.SerializerMethodField()
    currency = serializers.CharField(read_only=True)
    total_price_usd = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'order_type', 'current_version', 'custom_request', 'file_edit_request',
            'is_file_edit', 'assigned_staff',
            'total_price', 'currency', 'total_price_usd', 'status', 'deadline_hours', 'due_at', 'assigned_at',
            'is_overdue', 'payment_stages', 'deliverables', 'preview_image',
            'quality_approved', 'is_fully_paid', 'customer_approved', 'download_enabled_by_admin',
            'can_download', 'download_count', 'milestones',
            'revision_requests', 'revision_policy', 'created_at'
        ]

    def get_total_price_usd(self, obj):
        curr = getattr(obj, 'currency', 'INR') or 'INR'
        amt = float(obj.total_price or 0)
        return round(amt if (curr == 'USD' or amt <= 500) else amt / get_usd_to_inr_rate(), 2)

    def get_customer_approved(self, obj):
        return obj.milestones.filter(stage__icontains='Approved by Client').exists()

    def get_is_file_edit(self, obj):
        return obj.order_type == Order.OrderType.FILE_EDIT or bool(obj.file_edit_request_id or getattr(obj, 'file_edit_source', None))

    def get_preview_image(self, obj):
        # Preview image becomes visible once review is ready, submitted for QC, or in revision review
        if obj.status in [Order.Status.PREVIEW_READY, Order.Status.REVISION_REQUESTED, Order.Status.PENDING_REVIEW, Order.Status.PENDING_FINAL_PAYMENT, Order.Status.COMPLETED] or obj.quality_approved:
            return resolve_order_preview_image(obj, self.context.get('request'))
        return None

    def get_is_fully_paid(self, obj):
        stages = obj.payment_stages.all()
        if not stages.exists():
            return False
        return all(s.status == 'paid' for s in stages)

    def get_can_download(self, obj):
        # Client can download only when fully paid AND admin toggled ON
        return bool(self.get_is_fully_paid(obj) and obj.download_enabled_by_admin)

    def get_deliverables(self, obj):
        # Deliverables list is visible to client once files are uploaded so they can see packaged deliverables
        request = self.context.get('request')
        return OrderDeliverableSerializer(obj.deliverables.all(), many=True, context={'request': request}).data

    def get_revision_policy(self, obj):
        try:
            from apps.staff_management.models import PlatformSettings
            settings_obj = PlatformSettings.load()
            free_allowed = settings_obj.free_revisions_allowed
            extra_fee = float(settings_obj.extra_revision_fee)
        except Exception:
            free_allowed = 2
            extra_fee = 500.00
        used_count = obj.revision_requests.count()
        remaining_free = max(0, free_allowed - used_count)
        return {
            'free_revisions_allowed': free_allowed,
            'extra_revision_fee': extra_fee,
            'used_revisions': used_count,
            'remaining_free': remaining_free,
            'is_free_next': used_count < free_allowed
        }


# DEFAULT ORDER SERIALIZER (For fallback/compatibility)
OrderSerializer = AdminOrderSerializer
