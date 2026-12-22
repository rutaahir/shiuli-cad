from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('catalog', '0011_alter_productfile_file'),
    ]

    operations = [
        migrations.AddField(
            model_name='product',
            name='show_in_about',
            field=models.BooleanField(
                default=False,
                help_text="Whether this product's primary photo is featured in the About Us page 6-photo showcase",
            ),
        ),
        migrations.AddField(
            model_name='product',
            name='about_display_order',
            field=models.PositiveSmallIntegerField(
                blank=True,
                help_text='Display slot (1-6) on the About Us page',
                null=True,
            ),
        ),
    ]
