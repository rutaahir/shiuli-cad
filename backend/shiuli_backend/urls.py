from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView, SpectacularRedocView

from apps.payments.views_purchases import download_cad_file
import apps.services.views
import apps.payments.views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('download/<str:token>/', download_cad_file, name='root-download-cad-file'),

    # OpenAPI 3 Schema & Swagger UI
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),

    # API App Routes
    path('api/auth/', include('apps.accounts.urls')),
    path('api/catalog/', include('apps.catalog.urls')),
    path('api/custom-requests/', include('apps.custom_orders.urls_custom_requests')),
    path('api/option-groups/', include('apps.custom_orders.urls_option_groups')),
    path('api/option-values/', include('apps.custom_orders.urls_option_values')),
    path('api/orders/', include('apps.custom_orders.urls_orders')),
    path('api/revision-requests/', include('apps.custom_orders.urls_revisions')),
    path('api/staff/', include('apps.staff_management.urls_staff')),
    path('api/platform-settings/', include('apps.staff_management.urls_settings')),
    # Standard Razorpay Integration Endpoints
    path('api/create-order/', apps.payments.views.standard_create_order, name='standard-create-order'),
    path('api/create-order', apps.payments.views.standard_create_order),
    path('api/verify-payment/', apps.payments.views.standard_verify_payment, name='standard-verify-payment'),
    path('api/verify-payment', apps.payments.views.standard_verify_payment),

    path('api/payments/', include('apps.payments.urls_payments')),
    path('api/settlements/', include('apps.payments.urls_settlements')),
    path('api/notifications/', include('apps.notifications.urls')),
    path('api/contact/', include('apps.notifications.urls_contact')),
    path('api/services/', include('apps.services.urls')),
    path('api/testimonials/', include([
        path('', apps.services.views.TestimonialViewSet.as_view({'get': 'list', 'post': 'create'})),
        path('<int:pk>/', apps.services.views.TestimonialViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'})),
        path('<int:pk>/toggle-approve/', apps.services.views.TestimonialViewSet.as_view({'post': 'toggle_approve'})),
    ])),
    path('api/faqs/', include([
        path('', apps.services.views.FAQViewSet.as_view({'get': 'list', 'post': 'create'})),
        path('<int:pk>/', apps.services.views.FAQViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'})),
    ])),
    path('api/file-edits/', include('apps.file_edits.urls')),
    path('api/ai-jewellery/', include('apps.ai_jewellery.urls')),
    path('api/portfolio/', include('apps.portfolio.urls')),
    path('api/blog/', include('apps.blog.urls')),
    path('api/analytics/', include('apps.core.urls_analytics')),
]


from django.views.static import serve
from django.urls import re_path

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
else:
    # Ensure media files are accessible in production when served by application server
    urlpatterns += [
        re_path(r'^media/(?P<path>.*)$', serve, {'document_root': settings.MEDIA_ROOT}),
        re_path(r'^static/(?P<path>.*)$', serve, {'document_root': settings.STATIC_ROOT}),
    ]
