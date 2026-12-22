import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.catalog.models import Category, Product, ProductImage


@pytest.mark.django_db
def test_toggle_about_us_photos_limit_and_ordering():
    admin = User.objects.create_user(
        username="admin_about_test",
        email="admin_about@test.com",
        password="pass",
        role=User.Role.ADMIN,
        is_staff=True,
    )
    cat = Category.objects.create(name="Rings", slug="rings-about-test")

    products = []
    for i in range(1, 8):
        p = Product.objects.create(
            title=f"Ring Design {i}",
            slug=f"ring-design-about-{i}",
            category=cat,
            price=50 + i,
            description="Test ring",
            status=Product.Status.APPROVED,
            is_active=True,
        )
        ProductImage.objects.create(
            product=p,
            image_url=f"https://example.com/ring_{i}.jpg",
            is_primary=True,
        )
        products.append(p)

    # Product with no image should be rejected cleanly
    no_img_product = Product.objects.create(
        title="No Image Ring",
        slug="no-image-ring-about",
        category=cat,
        price=40,
        description="Missing photo",
        status=Product.Status.APPROVED,
        is_active=True,
    )

    client = APIClient()
    client.force_authenticate(user=admin)

    res_no_img = client.post(f"/api/catalog/products/{no_img_product.slug}/toggle-about-us/")
    assert res_no_img.status_code == 400

    # Select first 6 products (1/6 .. 6/6)
    for idx, p in enumerate(products[:6], 1):
        res = client.post(f"/api/catalog/products/{p.slug}/toggle-about-us/")
        assert res.status_code == 200
        assert res.data["show_in_about"] is True
        assert res.data["about_display_order"] == idx
        assert res.data["about_count"] == idx
        assert res.data["max_limit"] == 6

    # 7th product must be blocked at 6/6
    res_7th = client.post(f"/api/catalog/products/{products[6].slug}/toggle-about-us/")
    assert res_7th.status_code == 400
    assert res_7th.data["about_count"] == 6

    # Remove 2nd product -> remaining 5 re-number cleanly 1..5
    res_remove = client.post(f"/api/catalog/products/{products[1].slug}/toggle-about-us/")
    assert res_remove.status_code == 200
    assert res_remove.data["show_in_about"] is False
    assert res_remove.data["about_count"] == 5

    # Public endpoint returns ordered 5 photos without auth
    public_client = APIClient()
    res_pub = public_client.get("/api/catalog/products/about-us-photos/")
    assert res_pub.status_code == 200
    assert len(res_pub.data) == 5
    assert [item["about_display_order"] for item in res_pub.data] == [1, 2, 3, 4, 5]
    assert [item["slug"] for item in res_pub.data] == [
        products[0].slug,
        products[2].slug,
        products[3].slug,
        products[4].slug,
        products[5].slug,
    ]
