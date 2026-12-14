from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from apps.custom_orders.models import CustomRequest, Order

User = get_user_model()


class AdminCreateOrderWithoutAccountTest(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="studio_admin",
            email="admin@shiuli.test",
            password="adminpassword123",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.existing_client = User.objects.create_user(
            username="existing_client",
            email="existing@shiuli.test",
            password="clientpassword123",
            role=User.Role.CLIENT,
            first_name="Existing",
            last_name="Client",
        )

    def test_admin_create_new_customer_does_not_create_user_account(self):
        self.client.force_authenticate(user=self.admin)
        initial_user_count = User.objects.count()

        payload = {
            "client_name": "Walkin Customer",
            "client_email": "walkin@example.com",
            "client_phone": "+91 9876543210",
            "title": "Bespoke Gold Ring",
            "total_price": "300.00",
            "advance_amount": "30.00",
            "advance_paid": True,
        }

        response = self.client.post("/api/orders/admin-create/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)

        # No User account should be created
        self.assertEqual(User.objects.count(), initial_user_count)
        self.assertFalse(User.objects.filter(email__iexact="walkin@example.com").exists())

        # Order and CustomRequest should exist with client=None and contact details stored
        order = Order.objects.get(id=response.data["id"])
        self.assertIsNone(order.client)
        self.assertIsNotNone(order.custom_request)
        self.assertIsNone(order.custom_request.client)
        self.assertEqual(order.custom_request.contact_name, "Walkin Customer")
        self.assertEqual(order.custom_request.contact_email, "walkin@example.com")
        self.assertEqual(order.custom_request.contact_phone, "+91 9876543210")
        self.assertIsNone(response.data["client"])
        self.assertEqual(response.data["custom_request"]["client_name"], "Walkin Customer")

    def test_admin_create_existing_customer_links_existing_user(self):
        self.client.force_authenticate(user=self.admin)
        initial_user_count = User.objects.count()

        payload = {
            "client_id": self.existing_client.id,
            "client_name": "Existing Client",
            "client_email": "existing@shiuli.test",
            "title": "Bespoke Diamond Pendant",
            "total_price": "400.00",
            "advance_amount": "40.00",
            "advance_paid": False,
        }

        response = self.client.post("/api/orders/admin-create/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)

        self.assertEqual(User.objects.count(), initial_user_count)
        order = Order.objects.get(id=response.data["id"])
        self.assertEqual(order.client, self.existing_client)
        self.assertEqual(order.custom_request.client, self.existing_client)
