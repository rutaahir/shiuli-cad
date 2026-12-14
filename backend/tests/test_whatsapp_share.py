from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from apps.custom_orders.models import Order, OrderDeliverable

User = get_user_model()


class WhatsAppSelectiveShareTest(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="studio_admin_wa",
            email="admin_wa@shiuli.test",
            password="adminpassword123",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.order = Order.objects.create(
            order_type=Order.OrderType.CUSTOM,
            total_price="250.00",
        )
        self.render_del = OrderDeliverable.objects.create(
            order=self.order,
            file_type="render",
            original_filename="render1.png",
            file=SimpleUploadedFile("render1.png", b"PNGDATA", content_type="image/png"),
        )
        self.video_del = OrderDeliverable.objects.create(
            order=self.order,
            file_type="video",
            original_filename="turntable.mp4",
            file=SimpleUploadedFile("turntable.mp4", b"MP4DATA", content_type="video/mp4"),
        )
        self.zip_del = OrderDeliverable.objects.create(
            order=self.order,
            file_type="zip",
            original_filename="model.zip",
            file=SimpleUploadedFile("model.zip", b"ZIPDATA", content_type="application/zip"),
        )

    def test_selective_whatsapp_share_link_and_public_preview(self):
        self.client.force_authenticate(user=self.admin)
        # Admin selects only render and zip (not video)
        res = self.client.post(
            f"/api/orders/{self.order.id}/whatsapp-share-link/",
            {"deliverable_ids": [self.render_del.id, self.zip_del.id]},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        token = res.data["share_token"]
        self.assertEqual(res.data["count"], 2)

        # Unauthenticated customer opens public preview with ?s=token
        self.client.force_authenticate(user=None)
        preview_res = self.client.get(f"/api/orders/{self.order.id}/public-preview/?s={token}")
        self.assertEqual(preview_res.status_code, status.HTTP_200_OK, preview_res.data)
        returned_ids = {item["id"] for item in preview_res.data["items"]}
        self.assertEqual(returned_ids, {self.render_del.id, self.zip_del.id})

        # Shared zip is downloadable
        dl_zip = self.client.get(
            f"/api/orders/{self.order.id}/public-preview/download/{self.zip_del.id}/?s={token}"
        )
        self.assertEqual(dl_zip.status_code, status.HTTP_200_OK)

        # Unshared video is forbidden even with valid token
        dl_video = self.client.get(
            f"/api/orders/{self.order.id}/public-preview/download/{self.video_del.id}/?s={token}"
        )
        self.assertEqual(dl_video.status_code, status.HTTP_403_FORBIDDEN)

    def test_public_preview_approve_and_request_revision(self):
        self.client.force_authenticate(user=self.admin)
        token_res = self.client.post(
            f"/api/orders/{self.order.id}/whatsapp-share-link/",
            {"deliverable_ids": [self.render_del.id]},
            format="json",
        )
        token = token_res.data["share_token"]

        other_order = Order.objects.create(
            order_type=Order.OrderType.CUSTOM,
            total_price="100.00",
        )

        self.client.force_authenticate(user=None)
        # Missing token -> 403
        no_tok = self.client.get(f"/api/orders/{self.order.id}/public-preview/")
        self.assertEqual(no_tok.status_code, status.HTTP_403_FORBIDDEN)

        # Token for order 1 used on order 2 -> 403
        wrong_ord = self.client.get(f"/api/orders/{other_order.id}/public-preview/?s={token}")
        self.assertEqual(wrong_ord.status_code, status.HTTP_403_FORBIDDEN)

        # Revision without token -> 403
        no_tok_rev = self.client.post(
            f"/api/orders/{self.order.id}/public-preview/request-revision/",
            {"comment": "Unauthorized"},
            format="multipart",
        )
        self.assertEqual(no_tok_rev.status_code, status.HTTP_403_FORBIDDEN)

        # Revision with valid token -> 201
        rev_res = self.client.post(
            f"/api/orders/{self.order.id}/public-preview/request-revision/?s={token}",
            {"comment": "Please make prongs thinner."},
            format="multipart",
        )
        self.assertEqual(rev_res.status_code, status.HTTP_201_CREATED, rev_res.data)
        self.assertEqual(rev_res.data["revision_number"], 1)

        # Approve with valid token -> 200
        app_res = self.client.post(
            f"/api/orders/{self.order.id}/public-preview/approve/?s={token}"
        )
        self.assertEqual(app_res.status_code, status.HTTP_200_OK, app_res.data)
        self.assertTrue(app_res.data["already_approved"])

        from apps.notifications.models import Notification
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.admin,
                related_order=self.order,
                notification_type="order_approved",
            ).exists()
        )
