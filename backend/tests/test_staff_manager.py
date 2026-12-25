from django.test import TestCase
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.catalog.models import Category, Product
from apps.custom_orders.models import CustomRequest, Order, OrderMilestone
from apps.file_edits.models import FileEditRequest
from apps.notifications.models import ContactMessage
from apps.services.models import Testimonial


class StaffManagerRoleTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="superadmin_test",
            email="admin_test@example.com",
            password="Password123!",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.client_user = User.objects.create_user(
            username="client_priya",
            email="priya.secret@example.com",
            password="Password123!",
            first_name="Priya",
            last_name="Sharma",
            phone_number="+919876543210",
            role=User.Role.CLIENT,
        )
        self.staff_designer = User.objects.create_user(
            username="designer_test",
            email="designer@example.com",
            password="Password123!",
            role=User.Role.STAFF,
            is_staff=True,
        )

        self.cat = Category.objects.create(name="Rings", slug="rings-test")
        self.pending_product = Product.objects.create(
            title="Staff Pending Halo Ring",
            slug="staff-pending-halo-ring",
            category=self.cat,
            price=250.00,
            description="Test ring",
            status=Product.Status.PENDING,
            uploaded_by=self.staff_designer,
        )

        self.custom_req = CustomRequest.objects.create(
            client=self.client_user,
            contact_name="Priya Sharma",
            contact_phone="+919876543210",
            contact_email="priya.secret@example.com",
            category=self.cat,
            description="22K Yellow Gold ring. Phone: +919876543210 Email: priya.secret@example.com",
            estimated_price_shown=350.00,
            agreed_price=320.00,
            budget_range="$300 - $400",
            status=CustomRequest.Status.NEGOTIATING,
        )

        self.order = Order.objects.create(
            client=self.client_user,
            assigned_staff=self.staff_designer,
            order_type=Order.OrderType.CUSTOM,
            custom_request=self.custom_req,
            total_price=320.00,
            currency="USD",
            advance_amount=128.00,
            advance_paid=True,
            status=Order.Status.PENDING_REVIEW,
            deadline_hours=48,
        )
        OrderMilestone.objects.create(order=self.order, stage="Started Modeling")

        self.file_edit = FileEditRequest.objects.create(
            client=self.client_user,
            contact_name="Priya Sharma",
            contact_email="priya.secret@example.com",
            contact_phone="+919876543210",
            original_file_name="solitaire.3dm",
            original_file_format="3dm",
            description="Resize to 6.5 and call +919876543210",
            estimated_price_shown=80.00,
            quoted_price=95.00,
            status=FileEditRequest.Status.QUOTED,
        )

        self.contact_msg = ContactMessage.objects.create(
            name="Priya Sharma",
            email="priya.secret@example.com",
            phone="+919876543210",
            subject="Custom Necklace Inquiry",
            message="Hello studio, please check custom necklace feasibility.",
        )

        self.review = Testimonial.objects.create(
            name="Priya Sharma",
            role_or_company="Jewellery Buyer",
            quote="Excellent CAD mesh.",
            is_approved=False,
        )

        self.admin_api = APIClient()
        self.admin_api.force_authenticate(user=self.admin)

    def test_admin_can_crud_activate_disable_and_delete_staff_manager(self):
        # Create
        res = self.admin_api.post(
            "/api/staff/managers/",
            {
                "username": "mgr_rohan",
                "password": "ManagerPass@123",
                "first_name": "Rohan",
                "last_name": "Mehta",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        mgr_id = res.data["id"]
        self.assertEqual(res.data["role"], "staff_manager")
        self.assertTrue(res.data["is_active"])

        mgr_user = User.objects.get(id=mgr_id)
        self.assertFalse(mgr_user.is_staff)
        self.assertFalse(mgr_user.is_superuser)

        # Login succeeds while active
        anon = APIClient()
        login_ok = anon.post(
            "/api/auth/login/",
            {"username": "mgr_rohan", "password": "ManagerPass@123"},
            format="json",
        )
        self.assertEqual(login_ok.status_code, 200)
        self.assertEqual(login_ok.data["role"], "staff_manager")

        # Disable
        tog = self.admin_api.post(f"/api/staff/managers/{mgr_id}/toggle-active/")
        self.assertEqual(tog.status_code, 200)
        self.assertFalse(tog.data["is_active"])

        # Disabled user cannot log in
        login_blocked = anon.post(
            "/api/auth/login/",
            {"username": "mgr_rohan", "password": "ManagerPass@123"},
            format="json",
        )
        self.assertEqual(login_blocked.status_code, 401)

        # Re-activate & reset password
        tog2 = self.admin_api.post(f"/api/staff/managers/{mgr_id}/toggle-active/")
        self.assertEqual(tog2.status_code, 200)
        self.assertTrue(tog2.data["is_active"])

        patch_res = self.admin_api.patch(
            f"/api/staff/managers/{mgr_id}/",
            {"password": "NewMgrPass@999"},
            format="json",
        )
        self.assertEqual(patch_res.status_code, 200)

        login_new_pass = anon.post(
            "/api/auth/login/",
            {"username": "mgr_rohan", "password": "NewMgrPass@999"},
            format="json",
        )
        self.assertEqual(login_new_pass.status_code, 200)

        # Delete
        del_res = self.admin_api.delete(f"/api/staff/managers/{mgr_id}/")
        self.assertEqual(del_res.status_code, 200)
        self.assertFalse(User.objects.filter(id=mgr_id).exists())

    def test_staff_manager_allowed_tabs_and_pii_quote_isolation(self):
        mgr = User.objects.create_user(
            username="mgr_scope_test",
            password="Password123!",
            first_name="Kavya",
            last_name="Patel",
            role=User.Role.STAFF_MANAGER,
            is_staff=False,
            is_superuser=False,
        )
        mgr_api = APIClient()
        mgr_api.force_authenticate(user=mgr)

        # 1. Custom Requests: sees name & brief, NO email/phone/price/quotes, and cannot quote/negotiate/delete
        cr_list = mgr_api.get("/api/custom-requests/")
        self.assertEqual(cr_list.status_code, 200)
        item = cr_list.data[0]
        self.assertEqual(item["contact_name"], "Priya Sharma")
        self.assertEqual(item["contact_phone"], "")
        self.assertEqual(item["contact_email"], "")
        self.assertEqual(item["budget_range"], "")
        self.assertIsNone(item["agreed_price"])
        self.assertIsNone(item["estimated_price_shown"])
        self.assertEqual(item["messages"], [])
        self.assertNotIn("9876543210", item["description"])
        self.assertNotIn("priya.secret@example.com", item["description"])

        self.assertEqual(
            mgr_api.post(f"/api/custom-requests/{self.custom_req.id}/update-notes/", {"admin_call_notes": "Check prong size"}, format="json").status_code,
            200,
        )
        self.assertEqual(
            mgr_api.post(f"/api/custom-requests/{self.custom_req.id}/quote/", {"price": 500}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/custom-requests/{self.custom_req.id}/negotiate/", {"price": 450}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/custom-requests/{self.custom_req.id}/accept-quote/", {}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/custom-requests/{self.custom_req.id}/record-cash-payment/", {"amount": 100}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.patch(f"/api/custom-requests/{self.custom_req.id}/admin-update/", {"contact_phone": "+1"}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.delete(f"/api/custom-requests/{self.custom_req.id}/").status_code,
            403,
        )

        # 2. File Modifications: sees name & file specs, NO email/phone/price/quote
        fe_list = mgr_api.get("/api/file-edits/requests/")
        self.assertEqual(fe_list.status_code, 200)
        fe_item = fe_list.data[0]
        self.assertEqual(fe_item["contact_name"], "Priya Sharma")
        self.assertEqual(fe_item["contact_phone"], "")
        self.assertEqual(fe_item["contact_email"], "")
        self.assertEqual(fe_item["client_email"], "")
        self.assertIsNone(fe_item["quoted_price"])
        self.assertIsNone(fe_item["estimated_price_shown"])
        self.assertNotIn("9876543210", fe_item["description"])

        self.assertEqual(
            mgr_api.post(f"/api/file-edits/requests/{self.file_edit.id}/update-notes/", {"notes": "Mesh inspected"}, format="json").status_code,
            200,
        )
        self.assertEqual(
            mgr_api.post(f"/api/file-edits/requests/{self.file_edit.id}/quote/", {"price": 120}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/file-edits/requests/{self.file_edit.id}/negotiate/", {"price": 110}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/file-edits/requests/{self.file_edit.id}/approve/", {}, format="json").status_code,
            403,
        )

        # 3. Design Approvals & Work Deadlines & SLA
        ord_res = mgr_api.get("/api/orders/")
        self.assertEqual(ord_res.status_code, 200)
        ord_list = ord_res.data["results"] if isinstance(ord_res.data, dict) else ord_res.data
        ord_item = ord_list[0]
        self.assertEqual(ord_item["client"]["first_name"], "Priya")
        self.assertEqual(ord_item["client"]["email"], "")
        self.assertEqual(ord_item["client"]["phone_number"], "")
        self.assertIsNone(ord_item["total_price"])
        self.assertEqual(ord_item["payment_stages"], [])

        # Can approve/reject QC & update deadline, CANNOT change price/client or share on WhatsApp
        self.assertEqual(
            mgr_api.patch(f"/api/orders/{self.order.id}/admin-update/", {"deadline_hours": 72}, format="json").status_code,
            200,
        )
        self.assertEqual(
            mgr_api.patch(f"/api/orders/{self.order.id}/admin-update/", {"total_price": 999}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/orders/{self.order.id}/whatsapp-share-link/", {"deliverable_ids": []}, format="json").status_code,
            403,
        )
        self.assertEqual(
            mgr_api.post(f"/api/orders/{self.order.id}/admin-review/", {"decision": "approve"}, format="json").status_code,
            200,
        )

        # Pending catalog products + approve + client review toggle
        self.assertEqual(mgr_api.get("/api/catalog/products/pending/").status_code, 200)
        self.assertEqual(mgr_api.post(f"/api/catalog/products/{self.pending_product.slug}/approve/").status_code, 200)
        self.assertEqual(mgr_api.post(f"/api/testimonials/{self.review.id}/toggle-approve/").status_code, 200)

        # 4. Contact Inquiries: sees name & message, NO email/phone/IP, can mark read
        ct_res = mgr_api.get("/api/notifications/contact/")
        self.assertEqual(ct_res.status_code, 200)
        ct_list = ct_res.data["results"] if isinstance(ct_res.data, dict) else ct_res.data
        ct_item = ct_list[0]
        self.assertEqual(ct_item["name"], "Priya Sharma")
        self.assertEqual(ct_item["email"], "")
        self.assertEqual(ct_item["phone"], "")
        self.assertEqual(ct_item["ip_address"], "")
        self.assertEqual(
            mgr_api.post(f"/api/notifications/contact/{self.contact_msg.id}/read/", {"is_read": True}, format="json").status_code,
            200,
        )

        # 5. Admin-only endpoints are blocked (403)
        self.assertEqual(mgr_api.get("/api/staff/managers/").status_code, 403)
        self.assertEqual(mgr_api.get("/api/payments/gateway-log/").status_code, 403)
        self.assertEqual(mgr_api.get("/api/auth/admin/clients/").status_code, 403)
        self.assertEqual(mgr_api.get("/api/analytics/summary/").status_code, 403)
        self.assertEqual(mgr_api.get("/api/auth/designer-applications/").status_code, 403)
        self.assertEqual(mgr_api.patch("/api/platform-settings/", {"studio_name": "Hacked"}, format="json").status_code, 403)
