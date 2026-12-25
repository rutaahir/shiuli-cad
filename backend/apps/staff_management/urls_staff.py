from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import StaffViewSet, StaffManagerViewSet

router = DefaultRouter()
router.register(r'managers', StaffManagerViewSet, basename='staff-manager')
router.register(r'', StaffViewSet, basename='staff')

urlpatterns = [
    path('', include(router.urls)),
]
