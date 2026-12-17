from decimal import Decimal
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from apps.custom_orders.models import Order
from apps.payments.models import OrderPaymentStage, StaffWalletTransaction

User = get_user_model()


class StaffWalletAndFullPaymentTest(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin_wallet",
            email="admin_wallet@shiuli.test",
            password="password123",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.staff = User.objects.create_user(
            username="staff_wallet",
            email="staff_wallet@shiuli.test",
            password="password123",
            role=User.Role.STAFF,
        )

    def test_zero_dollar_stage_does_not_block_completion_or_download_unlock(self):
        order = Order.objects.create(
            order_type=Order.OrderType.CUSTOM,
            assigned_staff=self.staff,
            total_price=Decimal("2.00"),
            currency="USD",
            staff_payout_price=Decimal("1.60"),
            advance_amount=Decimal("2.00"),
            advance_paid=True,
            balance_paid=False,
            status=Order.Status.PENDING_REVIEW,
        )
        OrderPaymentStage.objects.create(
            order=order,
            label="Booking Confirmation Deposit",
            percentage=Decimal("100.00"),
            amount=Decimal("2.00"),
            order_index=0,
            trigger_type="immediate",
            status=OrderPaymentStage.Status.PAID,
        )
        OrderPaymentStage.objects.create(
            order=order,
            label="Final CAD Delivery",
            percentage=Decimal("0.00"),
            amount=Decimal("0.00"),
            order_index=1,
            trigger_type="on_final_delivery",
            status=OrderPaymentStage.Status.DUE,
        )

        self.client.force_authenticate(user=self.admin)
        rev_res = self.client.post(f"/api/orders/{order.id}/admin-review/", {"decision": "approve"}, format="json")
        self.assertEqual(rev_res.status_code, status.HTTP_200_OK, rev_res.data)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.COMPLETED)
        self.assertTrue(order.balance_paid)

        dl_res = self.client.post(f"/api/orders/{order.id}/toggle-download-permission/", {"enabled": True}, format="json")
        self.assertEqual(dl_res.status_code, status.HTTP_200_OK, dl_res.data)
        self.assertTrue(dl_res.data["download_enabled_by_admin"])

    def test_staff_credit_payout_request_and_immutability(self):
        order = Order.objects.create(
            order_type=Order.OrderType.CUSTOM,
            assigned_staff=self.staff,
            total_price=Decimal("125.00"),
            currency="USD",
            staff_payout_price=Decimal("100.00"),
            advance_amount=Decimal("125.00"),
            advance_paid=True,
            balance_paid=True,
            status=Order.Status.PENDING_REVIEW,
        )
        self.client.force_authenticate(user=self.admin)
        rev_res = self.client.post(f"/api/orders/{order.id}/admin-review/", {"decision": "approve"}, format="json")
        self.assertEqual(rev_res.status_code, status.HTTP_200_OK, rev_res.data)

        # Staff checks wallet summary -> $100.00 available credit
        self.client.force_authenticate(user=self.staff)
        sum_res = self.client.get("/api/settlements/wallet-summary/?mine=1")
        self.assertEqual(sum_res.status_code, status.HTTP_200_OK, sum_res.data)
        self.assertEqual(sum_res.data["available_credit"], 100.0)
        self.assertEqual(sum_res.data["max_requestable"], 100.0)

        # Over-limit request -> 400
        bad_req = self.client.post("/api/settlements/request-payout/", {"amount": 150, "payment_method": "upi"}, format="json")
        self.assertEqual(bad_req.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid custom request ($60.00) -> 201
        ok_req = self.client.post(
            "/api/settlements/request-payout/",
            {"amount": 60, "payment_method": "upi", "payout_details": "staff@upi"},
            format="json",
        )
        self.assertEqual(ok_req.status_code, status.HTTP_201_CREATED, ok_req.data)
        req_id = ok_req.data["payout_request"]["id"]

        # Admin pays the request
        self.client.force_authenticate(user=self.admin)
        pay_res = self.client.post(
            f"/api/settlements/payout-requests/{req_id}/pay/",
            {"transaction_ref": "UTR998877"},
            format="json",
        )
        self.assertEqual(pay_res.status_code, status.HTTP_200_OK, pay_res.data)

        # Staff remaining balance should be $40.00
        self.client.force_authenticate(user=self.staff)
        after_res = self.client.get("/api/settlements/wallet-summary/?mine=1")
        self.assertEqual(after_res.data["available_credit"], 40.0)
        self.assertEqual(len(after_res.data["transactions"]), 2)

        # Immutable check: deleting a StaffWalletTransaction raises PermissionError
        tx = StaffWalletTransaction.objects.first()
        with self.assertRaises(PermissionError):
            tx.delete()

    def test_custom_requests_list_with_linked_order_returns_200(self):
        from apps.custom_orders.models import CustomRequest
        client_user = User.objects.create_user(
            username="req_client",
            email="req_client@shiuli.test",
            password="password123",
            role=User.Role.CLIENT,
        )
        req1 = CustomRequest.objects.create(client=client_user, description="Rings brief")
        req2 = CustomRequest.objects.create(client=None, contact_name="Walkin", description="Admin brief")
        Order.objects.create(
            client=client_user,
            custom_request=req1,
            order_type=Order.OrderType.CUSTOM,
            total_price=Decimal("10.00"),
        )
        self.client.force_authenticate(user=self.admin)
        res = self.client.get("/api/custom-requests/")
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(len(res.data), 2)

        self.client.force_authenticate(user=client_user)
        c_res = self.client.get("/api/custom-requests/")
        self.assertEqual(c_res.status_code, status.HTTP_200_OK, c_res.data)
        self.assertEqual(len(c_res.data), 1)

    def test_order_full_payment_remaining_50_percent_with_credit(self):
        from apps.payments.models import ClientCreditAccount
        client_user = User.objects.create_user(
            username="credit_client",
            email="credit_client@shiuli.test",
            password="password123",
            role=User.Role.CLIENT,
        )
        ClientCreditAccount.objects.create(
            user=client_user,
            credit_limit=Decimal("100.00"),
            used_credit=Decimal("0.00"),
            status=ClientCreditAccount.Status.ACTIVE,
        )
        order = Order.objects.create(
            client=client_user,
            order_type=Order.OrderType.CUSTOM,
            total_price=Decimal("9.00"),
            currency="USD",
            advance_amount=Decimal("4.50"),
            advance_paid=True,
            balance_paid=False,
            status=Order.Status.PREVIEW_READY,
        )
        OrderPaymentStage.objects.create(
            order=order,
            label="50% Advance",
            percentage=Decimal("50.00"),
            amount=Decimal("4.50"),
            order_index=0,
            trigger_type="immediate",
            status=OrderPaymentStage.Status.PAID,
        )
        OrderPaymentStage.objects.create(
            order=order,
            label="50% Final Balance",
            percentage=Decimal("50.00"),
            amount=Decimal("4.50"),
            order_index=1,
            trigger_type="on_final_delivery",
            status=OrderPaymentStage.Status.DUE,
        )
        self.client.force_authenticate(user=client_user)
        res = self.client.post(
            "/api/payments/checkout-credit/",
            {"type": "order_full_payment", "order_id": order.id},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data["used_credit"], 4.5)
        self.assertEqual(res.data["available_credit"], 95.5)
        order.refresh_from_db()
        self.assertTrue(order.balance_paid)

    def test_staff_submit_for_review_requires_3dm_stl_or_zip(self):
        from apps.custom_orders.models import OrderDeliverable
        order = Order.objects.create(
            order_type=Order.OrderType.CUSTOM,
            assigned_staff=self.staff,
            total_price=Decimal("50.00"),
            currency="USD",
            status=Order.Status.WITH_DESIGNER,
        )
        OrderDeliverable.objects.create(order=order, file_type="render", original_filename="photo.jpg")
        OrderDeliverable.objects.create(order=order, file_type="video", original_filename="video.mp4")

        self.client.force_authenticate(user=self.staff)
        fail_res = self.client.post(f"/api/orders/{order.id}/submit-for-review/")
        self.assertEqual(fail_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Uploading a .zip allows QA submission
        OrderDeliverable.objects.create(order=order, file_type="zip", original_filename="all_files.zip")
        zip_ok = self.client.post(f"/api/orders/{order.id}/submit-for-review/")
        self.assertEqual(zip_ok.status_code, status.HTTP_200_OK, zip_ok.data)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING_REVIEW)

        # Uploading .stl or .3dm also allows QA submission
        order2 = Order.objects.create(
            order_type=Order.OrderType.CUSTOM,
            assigned_staff=self.staff,
            total_price=Decimal("50.00"),
            currency="USD",
            status=Order.Status.WITH_DESIGNER,
        )
        OrderDeliverable.objects.create(order=order2, file_type="stl", original_filename="ring.stl")
        stl_ok = self.client.post(f"/api/orders/{order2.id}/submit-for-review/")
        self.assertEqual(stl_ok.status_code, status.HTTP_200_OK, stl_ok.data)
