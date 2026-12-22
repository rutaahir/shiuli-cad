import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import {
  FolderKanban,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  FileCode,
  Box,
  Eye,
  Layers,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  UploadCloud,
  ChevronRight,
  Search,
  Filter,
  Tag,
  Lock,
  ArrowRight,
  ArrowLeft,
  Image as ImageIcon
} from 'lucide-react';
import { ProductModal } from '../common/ProductModal';
import { invalidateCatalog } from '../../services/catalogStore';

interface CategoryItem {
  id: number;
  name: string;
  slug: string;
  parent: number | null;
  parent_name?: string;
  display_order: number;
  subcategories: CategoryItem[];
  product_count: number;
  commission_percentage?: number | string;
  image?: string;
  image_url?: string;
  image_display?: string;
  tagline?: string;
}

interface DesignStyleItem {
  id: number;
  name: string;
}

interface BackendProduct {
  id: number;
  title: string;
  slug: string;
  category: number;
  category_name?: string;
  price: string | number;
  compare_at_price?: string | number;
  staff_price?: string | number;
  commission_rate?: string | number;
  is_active?: boolean;
  uploaded_by_name?: string;
  metal_weight_grams?: string | number;
  stone_count?: number;
  status: 'approved' | 'pending' | 'rejected';
  is_bestseller: boolean;
  is_new: boolean;
  is_featured?: boolean;
  show_in_about?: boolean;
  about_display_order?: number | null;
  primary_image?: string;
  created_at: string;
}

interface AboutUsPhotoSlot {
  id: number;
  slug: string;
  title: string;
  category_name?: string;
  primary_image: string | null;
  about_display_order: number;
}

export const AdminCatalogModule: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'products' | 'categories'>('products');
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [totalProductCount, setTotalProductCount] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(50);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [designStyles, setDesignStyles] = useState<DesignStyleItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [aboutUsPhotos, setAboutUsPhotos] = useState<AboutUsPhotoSlot[]>([]);
  const [togglingAboutSlug, setTogglingAboutSlug] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);

  // Stepper Modal State
  const [showProductStepper, setShowProductStepper] = useState<boolean>(false);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [uploadProgressText, setUploadProgressText] = useState<string>('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  // STEP 1 Form
  const [prodTitle, setProdTitle] = useState('');
  const [selectedParentCatId, setSelectedParentCatId] = useState<number | ''>('');
  const [selectedSubCatId, setSelectedSubCatId] = useState<number | ''>('');
  const [selectedStyleIds, setSelectedStyleIds] = useState<number[]>([]);
  const [newStyleName, setNewStyleName] = useState('');
  const [showAddStyleInput, setShowAddStyleInput] = useState(false);
  const [prodDescription, setProdDescription] = useState('');
  const [isBestseller, setIsBestseller] = useState(false);
  const [isNew, setIsNew] = useState(true);

  // STEP 2 Form
  const [prodPrice, setProdPrice] = useState<string>('');
  const [prodComparePrice, setProdComparePrice] = useState<string>('');
  const [prodMetalWeight, setProdMetalWeight] = useState<string>('');
  const [prodStoneCount, setProdStoneCount] = useState<string>('0');
  const [prodDimensions, setProdDimensions] = useState<string>('');
  const [prodTolerance, setProdTolerance] = useState<string>('±0.01 mm');

  // STEP 3 Media & CAD Files
  const [imageFiles, setImageFiles] = useState<{ file: File; isPrimary: boolean; previewUrl: string }[]>([]);
  const [file3dm, setFile3dm] = useState<File | null>(null);
  const [fileStl, setFileStl] = useState<File | null>(null);
  const [fileRender, setFileRender] = useState<File | null>(null);
  const [fileVideo, setFileVideo] = useState<File | null>(null);
  const [fileZip, setFileZip] = useState<File | null>(null);
  const [uploadProgressMap, setUploadProgressMap] = useState<Record<string, number>>({});

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  // Category Drawers/Modals
  const [showAddCategoryDrawer, setShowAddCategoryDrawer] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [newCatDisplayOrder, setNewCatDisplayOrder] = useState<number>(0);
  const [newCatCommission, setNewCatCommission] = useState<string>('20.00');
  const [newCatImageUrl, setNewCatImageUrl] = useState('');
  const [newCatImageFile, setNewCatImageFile] = useState<File | null>(null);
  const [newCatImagePreview, setNewCatImagePreview] = useState<string | null>(null);
  const [newCatTagline, setNewCatTagline] = useState('');
  const [catSubmitError, setCatSubmitError] = useState<string | null>(null);

  // Full Edit Category Modal State
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatSlug, setEditCatSlug] = useState('');
  const [editCatDisplayOrder, setEditCatDisplayOrder] = useState<number>(0);
  const [editCatCommission, setEditCatCommission] = useState<string>('20.00');
  const [editCatImageUrl, setEditCatImageUrl] = useState('');
  const [editCatImageFile, setEditCatImageFile] = useState<File | null>(null);
  const [editCatImagePreview, setEditCatImagePreview] = useState<string | null>(null);
  const [editCatTagline, setEditCatTagline] = useState('');
  const [editCatError, setEditCatError] = useState<string | null>(null);
  const [isUpdatingCat, setIsUpdatingCat] = useState(false);

  // Dynamic Category Commission Quick-Edit State
  const [editingCatCommissionId, setEditingCatCommissionId] = useState<number | null>(null);
  const [editCommissionVal, setEditCommissionVal] = useState<string>('20');

  const [addingSubCatParentId, setAddingSubCatParentId] = useState<number | null>(null);
  const [newSubCatName, setNewSubCatName] = useState('');
  const [newSubCatSlug, setNewSubCatSlug] = useState('');

  // Category Delete Warning State
  const [catDeleteWarning, setCatDeleteWarning] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleUpdateCategoryCommission = async (catId: number, newRate: number) => {
    if (isNaN(newRate) || newRate < 0 || newRate > 100) {
      alert('Please enter a valid commission percentage between 0 and 100.');
      return;
    }
    try {
      await api.updateCategory(catId, { commission_percentage: newRate });
      showToast(`Category commission updated to ${newRate}%.`);
      setEditingCatCommissionId(null);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to update commission.');
    }
  };

  const handleToggleProductActive = async (prod: BackendProduct) => {
    try {
      const res = await api.toggleProductActive(prod.slug);
      showToast(
        res.is_active
          ? `Product "${prod.title}" is now ACTIVE & live on store.`
          : `Product "${prod.title}" is now DISABLED & hidden from store.`
      );
      setProducts((prev) =>
        prev.map((p) => (p.slug === prod.slug ? { ...p, is_active: res.is_active } : p))
      );
    } catch (err: any) {
      alert(err.message || 'Failed to toggle product status.');
    }
  };

  const handleToggleProductFeatured = async (prod: BackendProduct) => {
    try {
      const res = await api.toggleProductFeatured(prod.slug);
      showToast(
        res.is_featured
          ? `⭐ "${prod.title}" will now SHOW in Home Marquee.`
          : `"${prod.title}" removed from Home Marquee.`
      );
      setProducts((prev) =>
        prev.map((p) => (p.slug === prod.slug ? { ...p, is_featured: res.is_featured } : p))
      );
      invalidateCatalog();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle home marquee selection.');
    }
  };

  const handlePushToPortfolio = async (prod: BackendProduct & { in_portfolio?: boolean }) => {
    try {
      const res = await api.pushProductToPortfolio(prod.slug);
      showToast(
        res.in_portfolio
          ? `✅ "${prod.title}" pushed to Portfolio Showcase!`
          : `"${prod.title}" removed from Portfolio Showcase.`
      );
      setProducts((prev) =>
        prev.map((p) => (p.slug === prod.slug ? { ...p, in_portfolio: res.in_portfolio } : p))
      );
    } catch (err: any) {
      alert(err.message || 'Failed to push product to portfolio.');
    }
  };

  const syncProductsWithAboutPhotos = (aboutItems: AboutUsPhotoSlot[]) => {
    const slotMap = new Map<number, number>();
    aboutItems.forEach((item, idx) => {
      slotMap.set(item.id, item.about_display_order || idx + 1);
    });
    setAboutUsPhotos(aboutItems);
    setProducts((prev) =>
      prev.map((p) => ({
        ...p,
        show_in_about: slotMap.has(p.id),
        about_display_order: slotMap.get(p.id) ?? null,
      }))
    );
  };

  const handleToggleAboutUs = async (slug: string, title?: string, currentlySelected?: boolean) => {
    if (!currentlySelected && aboutUsPhotos.length >= 6) {
      showToast('Maximum 6 photos can be set for About Us page (6/6). Remove one first.');
      return;
    }
    setTogglingAboutSlug(slug);
    try {
      const res = await api.toggleProductAboutUs(slug);
      const updatedList = Array.isArray(res?.about_photos) ? res.about_photos : [];
      syncProductsWithAboutPhotos(updatedList);
      showToast(
        res?.message ||
          (res?.show_in_about
            ? `🖼️ "${title || slug}" added to About Us photos (${updatedList.length}/6).`
            : `"${title || slug}" removed from About Us photos (${updatedList.length}/6).`)
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update About Us photos.');
    } finally {
      setTogglingAboutSlug(null);
    }
  };

  // Load Catalog Data from Backend — fetches ALL products across all pages
  const loadData = async () => {
    setIsLoading(true);
    try {
      const PAGE_SIZE = 200;

      const productQueryParams: Record<string, string> = {
        page_size: String(PAGE_SIZE),
        ...(statusFilter !== 'all' && statusFilter !== 'featured' && statusFilter !== 'about_us'
          ? { status: statusFilter }
          : {}),
        ...(statusFilter === 'featured' ? { is_featured: 'true' } : {}),
        ...(statusFilter === 'about_us' ? { show_in_about: 'true' } : {}),
      };

      const [catsRes, stylesRes, firstPage, aboutPhotosRes] = await Promise.all([
        api.getCategories(false),
        api.getDesignStyles(),
        api.getProducts(productQueryParams),
        api.getAboutUsPhotos().catch(() => [] as AboutUsPhotoSlot[]),
      ]);
      setCategories(Array.isArray(catsRes) ? catsRes : (catsRes as any)?.results || []);
      setDesignStyles(Array.isArray(stylesRes) ? stylesRes : (stylesRes as any)?.results || []);
      setAboutUsPhotos(Array.isArray(aboutPhotosRes) ? aboutPhotosRes : []);

      const totalCount: number = firstPage?.count ?? 0;
      const firstBatch: BackendProduct[] = firstPage?.results ?? (Array.isArray(firstPage) ? firstPage : []);

      // If backend returned a paginated response AND there are more pages, fetch them all
      let allProducts = [...firstBatch];
      if (totalCount > firstBatch.length) {
        const totalPages = Math.ceil(totalCount / PAGE_SIZE);
        const pagePromises = [];
        for (let page = 2; page <= totalPages; page++) {
          pagePromises.push(
            api.getProducts({
              page: String(page),
              ...productQueryParams,
            })
          );
        }
        const otherPages = await Promise.all(pagePromises);
        for (const pg of otherPages) {
          const pgData = pg?.results ?? (Array.isArray(pg) ? pg : []);
          allProducts = [...allProducts, ...pgData];
        }
      }

      setProducts(allProducts);
      setTotalProductCount(totalCount || allProducts.length);
    } catch (err: any) {
      console.error('Failed to load catalog data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  // Helper: Flatten subcategories for cascading dropdown
  const parentCategories = categories.filter((c) => !c.parent);
  const activeSubcategories = parentCategories.find((c) => c.id === selectedParentCatId)?.subcategories || [];

  // Auto-slugify helpers
  const handleCatNameChange = (val: string) => {
    setNewCatName(val);
    setNewCatSlug(val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, ''));
  };

  const handleSubCatNameChange = (val: string) => {
    setNewSubCatName(val);
    setNewSubCatSlug(val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, ''));
  };

  // Handle Creating Top Category
  const handleCreateTopCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatSubmitError(null);
    try {
      const created = await api.createCategory({
        name: newCatName,
        slug: newCatSlug || undefined,
        parent: null,
        display_order: Number(newCatDisplayOrder),
        commission_percentage: Number(newCatCommission) || 20,
        image_url: newCatImageUrl || undefined,
        image: newCatImageFile || undefined,
        tagline: newCatTagline || undefined,
      });
      invalidateCatalog();
      showToast(`Category "${created.name}" created successfully!`);
      setShowAddCategoryDrawer(false);
      setNewCatName('');
      setNewCatSlug('');
      setNewCatDisplayOrder(0);
      setNewCatCommission('20.00');
      setNewCatImageUrl('');
      setNewCatImageFile(null);
      setNewCatImagePreview(null);
      setNewCatTagline('');
      loadData();
    } catch (err: any) {
      setCatSubmitError(err.message || 'Failed to create category.');
    }
  };

  // Open Edit Category Drawer
  const handleOpenEditCategory = (cat: CategoryItem) => {
    setEditingCategory(cat);
    setEditCatName(cat.name);
    setEditCatSlug(cat.slug);
    setEditCatDisplayOrder(cat.display_order ?? 0);
    setEditCatCommission(String(cat.commission_percentage != null ? cat.commission_percentage : 20));
    const currentImg = (cat as any).image_display || cat.image || cat.image_url || '';
    setEditCatImageUrl(cat.image_url || '');
    setEditCatImageFile(null);
    setEditCatImagePreview(currentImg || null);
    setEditCatTagline(cat.tagline || '');
    setEditCatError(null);
  };

  // Save Edited Category
  const handleSaveEditCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    setEditCatError(null);
    setIsUpdatingCat(true);
    try {
      await api.updateCategory(editingCategory.id, {
        name: editCatName,
        slug: editCatSlug || undefined,
        display_order: Number(editCatDisplayOrder),
        commission_percentage: Number(editCatCommission) || 20,
        image_url: editCatImageUrl || undefined,
        image: editCatImageFile || undefined,
        tagline: editCatTagline || undefined,
      });
      invalidateCatalog();
      showToast(`Category "${editCatName}" updated successfully!`);
      setEditingCategory(null);
      setEditCatImageFile(null);
      setEditCatImagePreview(null);
      loadData();
    } catch (err: any) {
      setEditCatError(err.message || 'Failed to update category.');
    } finally {
      setIsUpdatingCat(false);
    }
  };

  // Handle Creating Sub-category
  const handleCreateSubCategory = async (parentId: number) => {
    if (!newSubCatName) return;
    try {
      const created = await api.createCategory({
        name: newSubCatName,
        slug: newSubCatSlug || undefined,
        parent: parentId,
      });
      showToast(`Sub-category "${created.name}" added!`);
      setAddingSubCatParentId(null);
      setNewSubCatName('');
      setNewSubCatSlug('');
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to create subcategory.');
    }
  };

  // Handle Category Deletion with Product Count Check
  const handleDeleteCategory = async (cat: CategoryItem) => {
    let force = false;
    if (cat.product_count > 0) {
      const confirmForce = window.confirm(
        `Category "${cat.name}" has ${cat.product_count} assigned product(s).\n\nDo you want to automatically remove all assigned products and delete category "${cat.name}"?`
      );
      if (!confirmForce) return;
      force = true;
    } else {
      if (!window.confirm(`Are you sure you want to delete category "${cat.name}"?`)) return;
    }

    try {
      await api.deleteCategory(cat.id, force);
      showToast(`Category "${cat.name}" deleted.`);
      setCatDeleteWarning(null);
      loadData();
    } catch (err: any) {
      setCatDeleteWarning(err.message || 'Failed to delete category.');
    }
  };

  // Handle Sub-category Deletion with Product Reassign Option
  const handleDeleteSubCategory = async (sub: CategoryItem, parentCat: CategoryItem) => {
    let force = false;
    let reassign = false;
    if (sub.product_count > 0) {
      const confirmForce = window.confirm(
        `Sub-category "${sub.name}" has ${sub.product_count} assigned product(s).\n\nDo you want to automatically remove all assigned products and delete sub-category "${sub.name}"?`
      );
      if (!confirmForce) return;
      force = true;
    } else {
      if (!window.confirm(`Are you sure you want to delete sub-category "${sub.name}"?`)) {
        return;
      }
    }

    try {
      await api.deleteCategory(sub.id, force, reassign);
      showToast(`Sub-category "${sub.name}" deleted successfully.`);
      setCatDeleteWarning(null);
      loadData();
    } catch (err: any) {
      setCatDeleteWarning(err.message || `Failed to delete sub-category "${sub.name}".`);
    }
  };

  // Create Design Style tag on the fly
  const handleInlineCreateStyle = async () => {
    if (!newStyleName.trim()) return;
    try {
      const created = await api.createDesignStyle(newStyleName.trim());
      setDesignStyles([...designStyles, created]);
      setSelectedStyleIds([...selectedStyleIds, created.id]);
      setNewStyleName('');
      setShowAddStyleInput(false);
      showToast(`Style tag "${created.name}" added!`);
    } catch (err: any) {
      alert(err.message || 'Failed to add design style.');
    }
  };

  // Multi-image selection helper
  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArr = Array.from(e.target.files);
      const newItems = filesArr.map((f: File, idx: number) => ({
        file: f,
        isPrimary: imageFiles.length === 0 && idx === 0,
        previewUrl: URL.createObjectURL(f),
      }));
      setImageFiles([...imageFiles, ...newItems]);
    }
  };

  const setPrimaryImage = (index: number) => {
    setImageFiles(
      imageFiles.map((img, i) => ({
        ...img,
        isPrimary: i === index,
      }))
    );
  };

  const removeImageFile = (index: number) => {
    setImageFiles(imageFiles.filter((_, i) => i !== index));
  };

  // Final Publish Stepper Submission (Create-Then-Attach Pattern)
  const handleFinalPublish = async () => {
    setSubmitError(null);
    setIsSubmitting(true);

    // Validation
    const targetCatId = selectedSubCatId || selectedParentCatId;
    if (!targetCatId) {
      setSubmitError('Please select a Category before publishing.');
      setIsSubmitting(false);
      return;
    }

    if (prodComparePrice && Number(prodComparePrice) <= Number(prodPrice)) {
      setSubmitError('Compare-at price must be greater than standard Price.');
      setIsSubmitting(false);
      return;
    }

    try {
      // Step A: Create Product Record (Status = PENDING)
      setUploadProgressText('Creating Product Record in Database...');
      const createdProduct = await api.createProduct({
        title: prodTitle,
        category: Number(targetCatId),
        style_tags: selectedStyleIds,
        price: Number(prodPrice),
        compare_at_price: prodComparePrice ? Number(prodComparePrice) : undefined,
        description: prodDescription || 'Parametric luxury jewellery CAD model pre-tested for casting.',
        metal_weight_grams: prodMetalWeight ? Number(prodMetalWeight) : undefined,
        stone_count: Number(prodStoneCount) || 0,
        is_bestseller: isBestseller,
        is_new: isNew,
      });

      const productSlug = createdProduct.slug;

      // Step B: Upload Product Images
      if (imageFiles.length > 0) {
        setUploadProgressText(`Uploading ${imageFiles.length} Product Images...`);
        for (let i = 0; i < imageFiles.length; i++) {
          const imgItem = imageFiles[i];
          await api.uploadProductImage(productSlug, imgItem.file, imgItem.isPrimary, i);
        }
      }

      // Step C: Upload CAD Files (with per-file progress tracking)
      const cadUploads: { file: File; type: '3dm' | 'stl' | 'render' | 'video' | 'zip'; label: string }[] = [];
      if (file3dm) cadUploads.push({ file: file3dm, type: '3dm', label: '.3DM Rhino File' });
      if (fileStl) cadUploads.push({ file: fileStl, type: 'stl', label: '.STL Print File' });
      if (fileRender) cadUploads.push({ file: fileRender, type: 'render', label: 'Render Image' });
      if (fileVideo) cadUploads.push({ file: fileVideo, type: 'video', label: '360° Video' });
      if (fileZip) cadUploads.push({ file: fileZip, type: 'zip', label: 'ZIP Archive' });

      for (let ci = 0; ci < cadUploads.length; ci++) {
        const { file, type, label } = cadUploads[ci];
        setUploadProgressText(`Uploading ${label} (${ci + 1}/${cadUploads.length})...`);
        setUploadProgressMap((prev) => ({ ...prev, [type]: 0 }));
        await api.uploadProductFile(productSlug, file, type, (pct) => {
          setUploadProgressMap((prev) => ({ ...prev, [type]: pct }));
          setUploadProgressText(`Uploading ${label}: ${pct}% (${ci + 1}/${cadUploads.length})`);
        });
        setUploadProgressMap((prev) => ({ ...prev, [type]: 100 }));
      }

      // Final Step: Transition to APPROVED status for Admin
      setUploadProgressText('Finalizing & Publishing Live...');
      await api.approveProduct(productSlug);

      setIsSubmitting(false);
      setShowProductStepper(false);
      showToast(`"${prodTitle}" is now live on the store!`);

      // Reset form
      setProdTitle('');
      setSelectedParentCatId('');
      setSelectedSubCatId('');
      setSelectedStyleIds([]);
      setProdDescription('');
      setProdPrice('');
      setProdComparePrice('');
      setProdMetalWeight('');
      setProdStoneCount('0');
      setImageFiles([]);
      setFile3dm(null);
      setFileStl(null);
      setFileRender(null);
      setFileVideo(null);
      setFileZip(null);
      setUploadProgressMap({});
      setCurrentStep(1);

      loadData();
    } catch (err: any) {
      setIsSubmitting(false);
      setSubmitError(err.message || 'Product creation failed midway. Check entered values and retry.');
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.category_name && p.category_name.toLowerCase().includes(searchQuery.toLowerCase()));
    if (!matchesSearch) return false;
    if (statusFilter === 'featured') return Boolean(p.is_featured);
    if (statusFilter === 'about_us') return Boolean(p.show_in_about);
    return true;
  });

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage) || 1;
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedProducts = filteredProducts.slice(
    (validCurrentPage - 1) * itemsPerPage,
    validCurrentPage * itemsPerPage
  );

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-[#09112B] border border-[#D4AF37] text-white text-xs shadow-2xl animate-in slide-in-from-bottom">
          <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#E8D7B7] shadow-[0_4px_20px_rgba(23,52,92,0.04)]">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#17345C] text-[#D9B66F] border border-[#E8D7B7]/40 text-[10px] font-mono font-bold uppercase tracking-widest shadow-xs">
              Live Database Integration
            </span>
            <span className="text-xs text-[#B88732] font-mono">• Catalog Admin</span>
          </div>
          <h1 className="font-serif text-2xl md:text-3xl font-bold text-[#17345C] tracking-tight mt-1.5">
            Categories & Published Catalog
          </h1>
          <p className="text-xs text-[#687386] mt-0.5 font-light">
            Manage ready-to-download CAD models, 3DM/STL attachments, and category taxonomies.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-[#FFF9F0] p-1 rounded-xl border border-[#E8D7B7] text-xs font-semibold">
            <button
              onClick={() => setActiveTab('products')}
              className={`px-3.5 py-1.5 rounded-lg transition-all ${
                activeTab === 'products'
                  ? 'bg-[#17345C] text-[#FFF9F0] shadow-sm font-bold'
                  : 'text-[#17345C]/70 hover:text-[#17345C] hover:bg-white/60'
              }`}
            >
              Products ({totalProductCount || products.length})
            </button>
            <button
              onClick={() => setActiveTab('categories')}
              className={`px-3.5 py-1.5 rounded-lg transition-all ${
                activeTab === 'categories'
                  ? 'bg-[#17345C] text-[#FFF9F0] shadow-sm font-bold'
                  : 'text-[#17345C]/70 hover:text-[#17345C] hover:bg-white/60'
              }`}
            >
              Category Tree
            </button>
          </div>

          <button
            onClick={() => {
              setEditingProduct(null);
              setIsEditModalOpen(true);
            }}
            className="btn-gold-luxury px-4 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 shadow-md"
          >
            <Plus className="w-4 h-4 text-[#0B1330]" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Main Tab View */}
      {activeTab === 'products' ? (
        <div className="bg-white rounded-2xl border border-[#E8D7B7] shadow-[0_4px_20px_rgba(23,52,92,0.04)] overflow-hidden space-y-0">
          {/* Filter Bar */}
          <div className="p-4 border-b border-[#E8D7B7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FFFDF9]">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#B88732]" />
              <input
                type="text"
                placeholder="Search products by title or category..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] text-xs text-[#17243B] placeholder-[#687386]/70 focus:outline-none focus:border-[#D9B66F] focus:ring-1 focus:ring-[#D9B66F]"
              />
            </div>

            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span
                className={`px-3 py-1.5 rounded-xl font-mono font-bold border flex items-center gap-1.5 ${
                  aboutUsPhotos.length >= 6
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-[#FFF9F0] text-[#17345C] border-[#E8D7B7]'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#B88732]" />
                <span>About Us Photos: {aboutUsPhotos.length}/6</span>
              </span>
              <Filter className="w-3.5 h-3.5 text-[#B88732]" />
              <span className="text-[#687386] font-mono">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] text-xs text-[#17243B] font-medium focus:outline-none focus:border-[#D9B66F]"
              >
                <option value="all">All Products</option>
                <option value="featured">⭐ Show in Home (Marquee)</option>
                <option value="about_us">🖼️ About Us Photos ({aboutUsPhotos.length}/6)</option>
                <option value="approved">Live / Approved</option>
                <option value="pending">Draft / Pending</option>
              </select>
            </div>
          </div>

          {/* About Us 6-Photo Showcase Strip */}
          <div className="px-4 py-3 border-b border-[#E8D7B7] bg-[#FAF8F5] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#17345C] text-[#F5E7A3] font-mono text-[10px] font-bold">
                {aboutUsPhotos.length}/6 SELECTED
              </span>
              <span className="text-xs font-semibold text-[#17345C]">
                About Us Page Photos ("What We Craft" 6-Card Grid)
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {Array.from({ length: 6 }).map((_, idx) => {
                const slot = aboutUsPhotos[idx];
                const slotNum = idx + 1;
                if (slot) {
                  return (
                    <div
                      key={`about-slot-${slot.id}`}
                      className="relative group w-full sm:w-20 h-12 rounded-xl border border-[#D9B66F] bg-white overflow-hidden shadow-2xs"
                      title={`Slot ${slotNum}/6: ${slot.title} — click × to remove`}
                    >
                      {slot.primary_image ? (
                        <img
                          src={slot.primary_image}
                          alt={slot.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-[#687386]">
                          NO IMG
                        </div>
                      )}
                      <span className="absolute bottom-0.5 left-0.5 px-1 py-0.2 rounded bg-[#17345C]/90 text-[#F5E7A3] text-[9px] font-mono font-bold">
                        {slotNum}/6
                      </span>
                      <button
                        type="button"
                        disabled={togglingAboutSlug === slot.slug}
                        onClick={() => handleToggleAboutUs(slot.slug, slot.title, true)}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer shadow-xs"
                        title={`Remove "${slot.title}" from About Us`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={`about-empty-${slotNum}`}
                    className="w-full sm:w-20 h-12 rounded-xl border border-dashed border-[#D9B66F]/60 bg-white/60 flex flex-col items-center justify-center text-[10px] font-mono text-[#8C6D2B]"
                    title={`Empty About Us slot ${slotNum}/6`}
                  >
                    <span>{slotNum}/6</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Products Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gradient-to-r from-[#17345C] to-[#142C4E] text-[#FFF9F0] text-[11px] font-mono uppercase tracking-wider border-b border-[#E8D7B7]">
                  <th className="p-4 font-semibold text-[#D9B66F]">Design & Title</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">Category & Designer</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">Pricing</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">Show in Home</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">About Us ({aboutUsPhotos.length}/6)</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">Portfolio</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">Store Visibility</th>
                  <th className="p-4 font-semibold text-[#D9B66F]">Status</th>
                  <th className="p-4 font-semibold text-[#D9B66F] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D7B7]/40 text-xs">
                {paginatedProducts.map((prod) => (
                  <tr key={prod.id} className="hover:bg-[#FFF9F0]/60 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        {prod.primary_image ? (
                          <img
                            src={prod.primary_image}
                            alt={prod.title}
                            className="w-11 h-11 rounded-xl object-cover border border-[#E8D7B7] shadow-xs"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] flex items-center justify-center text-[#B88732] font-mono text-[10px] font-bold">
                            NO IMG
                          </div>
                        )}
                        <div>
                          <div className="font-serif font-bold text-[#17345C] text-sm">{prod.title}</div>
                          <div className="text-[10px] text-[#687386] font-mono">SKU: {prod.slug}</div>
                        </div>
                      </div>
                    </td>

                    <td className="p-4 font-medium text-[#17243B]">
                      <div className="space-y-1">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#FFF9F0] border border-[#E8D7B7] font-mono text-[11px] text-[#17345C] inline-block font-semibold">
                          {prod.category_name || 'Uncategorized'}
                        </span>
                        <div className="text-[10px] text-[#687386] font-mono">
                          By: <strong className="text-[#17345C]">{prod.uploaded_by_name || 'Admin'}</strong>
                        </div>
                      </div>
                    </td>

                    <td className="p-4 font-mono font-bold text-[#17345C]">
                      <div>
                        ${prod.price}
                        {prod.compare_at_price && (
                          <span className="text-[10px] text-[#8C9AA8] line-through ml-1.5">
                            ${prod.compare_at_price}
                          </span>
                        )}
                      </div>
                      {prod.staff_price != null && (
                        <div className="text-[10px] text-emerald-700 font-semibold font-mono">
                          Staff: ${prod.staff_price} ({100 - (Number(prod.commission_rate) || 20)}%)
                        </div>
                      )}
                    </td>

                    {/* Show in Home Marquee Toggle */}
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => handleToggleProductFeatured(prod)}
                        className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                          prod.is_featured
                            ? 'bg-[#FFF9F0] text-[#B88732] border border-[#D9B66F] hover:bg-[#D9B66F]/20'
                            : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'
                        }`}
                        title={prod.is_featured ? 'Click to Remove from Home Marquee' : 'Click to Show in Home Marquee'}
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${prod.is_featured ? 'text-[#B88732] fill-[#D9B66F]' : 'text-slate-400'}`} />
                        <span>{prod.is_featured ? 'In Marquee' : 'Off'}</span>
                      </button>
                    </td>

                    {/* Set About Us Photo (Max 6) */}
                    <td className="p-4">
                      {(() => {
                        const slotIdx = aboutUsPhotos.findIndex((a) => a.id === prod.id);
                        const isSelected = slotIdx !== -1 || Boolean(prod.show_in_about);
                        const slotNumber = slotIdx !== -1 ? slotIdx + 1 : (prod.about_display_order || aboutUsPhotos.length);
                        const isFull = !isSelected && aboutUsPhotos.length >= 6;
                        const isBusy = togglingAboutSlug === prod.slug;

                        return (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleAboutUs(prod.slug, prod.title, isSelected)}
                            className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-60 ${
                              isSelected
                                ? 'bg-[#17345C] text-[#F5E7A3] border border-[#D9B66F] hover:bg-[#142C4E]'
                                : isFull
                                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                : 'bg-[#FFF9F0] text-[#17345C] border border-[#E8D7B7] hover:border-[#D9B66F] hover:bg-[#D9B66F]/15'
                            }`}
                            title={
                              isSelected
                                ? `Selected for About Us (${slotNumber}/6) — click to remove`
                                : isFull
                                ? 'Maximum 6 photos reached (6/6) — remove one first'
                                : `Set photo in About Us page (${aboutUsPhotos.length}/6 used)`
                            }
                          >
                            <ImageIcon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#F5E7A3]' : isFull ? 'text-slate-400' : 'text-[#B88732]'}`} />
                            <span>
                              {isSelected
                                ? `✓ ${slotNumber}/6`
                                : isFull
                                ? 'Full (6/6)'
                                : `+ About (${aboutUsPhotos.length}/6)`}
                            </span>
                          </button>
                        );
                      })()}
                    </td>

                    {/* Push to Portfolio Toggle */}
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => handlePushToPortfolio(prod)}
                        className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap ${
                          (prod as any).in_portfolio
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
                            : 'bg-[#17345C]/5 text-[#17345C] border border-[#E8D7B7] hover:bg-[#FFF9F0] hover:border-[#D9B66F]'
                        }`}
                        title={(prod as any).in_portfolio ? 'Click to remove from Portfolio Showcase' : 'Click to push photo & description to Portfolio Showcase'}
                      >
                        <span>{(prod as any).in_portfolio ? '✓ In Portfolio' : 'Push to Portfolio'}</span>
                      </button>
                    </td>

                    {/* Store Visibility Toggle */}
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => handleToggleProductActive(prod)}
                        className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                          prod.is_active !== false
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
                            : 'bg-slate-50 text-slate-600 border border-slate-300 hover:bg-slate-100'
                        }`}
                        title={prod.is_active !== false ? 'Click to Disable / Hide from store' : 'Click to Enable / Show on store'}
                      >
                        <span className={`w-2 h-2 rounded-full ${prod.is_active !== false ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                        <span>{prod.is_active !== false ? 'Active' : 'Disabled'}</span>
                      </button>
                    </td>

                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                          prod.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                            : 'bg-amber-50 text-amber-800 border border-amber-300'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            prod.status === 'approved' ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        {prod.status === 'approved' ? 'Published Live' : 'Draft / Uploading'}
                      </span>
                    </td>

                    <td className="p-4 text-right space-x-2">
                      <button
                        onClick={async () => {
                          try {
                            const fullProd = await api.getProductBySlug(prod.slug).catch(() => prod);
                            setEditingProduct(fullProd || prod);
                            setIsEditModalOpen(true);
                          } catch {
                            setEditingProduct(prod);
                            setIsEditModalOpen(true);
                          }
                        }}
                        className="p-2 rounded-xl text-[#17345C] bg-[#FFF9F0] hover:bg-[#D9B66F]/20 border border-[#E8D7B7] transition-all inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                        title="Edit Product"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-[#B88732]" />
                        <span>Edit</span>
                      </button>

                      {prod.status !== 'approved' && (
                        <button
                          onClick={async () => {
                            try {
                              await api.approveProduct(prod.slug);
                              showToast(`"${prod.title}" is now Published Live!`);
                              await loadData();
                            } catch (err: any) {
                              showToast(err.message || 'Failed to publish product. Please try again.');
                            }
                          }}
                          className="p-2 rounded-xl text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 transition-all inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                          title="Publish — approve and make live on store"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Publish</span>
                        </button>
                      )}

                      <button
                        onClick={async () => {
                          const identifier = prod.slug || prod.id;
                          if (window.confirm(`Are you sure you want to permanently delete "${prod.title}"?`)) {
                            try {
                              await api.deleteProduct(identifier);
                              showToast(`Product "${prod.title}" deleted.`);
                              await loadData();
                            } catch (err: any) {
                              console.error('Delete product failed:', err);
                              showToast(err.message || 'Failed to delete product. Please try again.');
                            }
                          }
                        }}
                        className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200 transition-all cursor-pointer"
                        title="Delete Product"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-[#687386] font-mono">
                      No products found in live database matching your query.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer with Pagination & Page Size */}
          <div className="p-4 border-t border-[#E8D7B7] flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#FFFDF9] text-xs text-[#687386]">
            <div className="flex items-center gap-2">
              <span>Show</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#FFF9F0] border border-[#E8D7B7] text-[#17345C] font-semibold focus:outline-none"
              >
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
              <span>products per page</span>
              <span className="text-[#E8D7B7]">|</span>
              <span>
                Showing{' '}
                <strong className="text-[#17345C]">
                  {filteredProducts.length === 0
                    ? 0
                    : `${(validCurrentPage - 1) * itemsPerPage + 1}–${Math.min(
                        validCurrentPage * itemsPerPage,
                        filteredProducts.length
                      )}`}
                </strong>{' '}
                of <strong className="text-[#17345C]">{totalProductCount || filteredProducts.length}</strong> total
              </span>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5 font-medium">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={validCurrentPage === 1}
                  className="px-3 py-1.5 rounded-lg border border-[#E8D7B7] bg-[#FFF9F0] text-[#17345C] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-3 py-1 font-mono text-[#17345C] font-bold">
                  Page {validCurrentPage} of {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={validCurrentPage === totalPages}
                  className="px-3 py-1.5 rounded-lg border border-[#E8D7B7] bg-[#FFF9F0] text-[#17345C] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Categories Taxonomy & Tree View */
        <div className="bg-white rounded-2xl border border-[#E8D7B7] p-6 shadow-[0_4px_20px_rgba(23,52,92,0.04)] space-y-6">
          {catDeleteWarning && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between animate-fadeIn">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="font-medium">{catDeleteWarning}</span>
              </div>
              <button
                onClick={() => setCatDeleteWarning(null)}
                className="text-rose-700 hover:text-rose-950 font-bold underline text-[11px]"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
            <div>
              <h3 className="font-serif text-lg font-bold text-[#17345C]">Category Taxonomy Hierarchy</h3>
              <p className="text-xs text-[#687386]">Live product counts auto-calculated from database.</p>
            </div>
            <button
              onClick={() => setShowAddCategoryDrawer(true)}
              className="btn-gold-luxury px-4 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 shadow-md"
            >
              <Plus className="w-3.5 h-3.5 text-[#0B1330]" />
              <span>+ New Category</span>
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {parentCategories.map((cat) => (
              <div key={cat.id} className="p-5 rounded-2xl bg-[#FFFDF9] border border-[#E8D7B7] space-y-3 shadow-xs hover:border-[#D9B66F] transition-all">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {/* Category Image Thumbnail */}
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#17345C] border border-[#E8D7B7]/40 flex items-center justify-center shrink-0 p-1 shadow-xs">
                      <img
                        src={(cat as any).image_display || (cat as any).image_url || cat.image || 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=200&q=80'}
                        alt={cat.name}
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=200&q=80';
                        }}
                      />
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-serif text-base font-bold text-[#17345C]">{cat.name}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#17345C] text-[#FFF9F0] border border-[#E8D7B7]/40 text-[10px] font-mono font-bold shadow-xs">
                          Order #{cat.display_order ?? 0}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FFF9F0] border border-[#E8D7B7] text-[#17345C] text-[10px] font-mono font-bold">
                          {cat.product_count} Products
                        </span>
                      </div>
                      {cat.tagline && (
                        <p className="text-[11px] text-[#687386] font-light mt-0.5">{cat.tagline}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Category Commission Badge & Inline Editor */}
                    {editingCatCommissionId === cat.id ? (
                      <div className="flex items-center gap-1 bg-white border border-[#D9B66F] px-2 py-0.5 rounded-lg shadow-xs">
                        <span className="text-[10px] text-[#687386] font-mono">Commission:</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          value={editCommissionVal}
                          onChange={(e) => setEditCommissionVal(e.target.value)}
                          className="w-14 px-1 py-0.5 text-xs font-mono font-bold border border-[#E8D7B7] rounded focus:outline-none focus:border-[#D9B66F]"
                          autoFocus
                        />
                        <span className="font-mono text-xs text-[#17345C]">%</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateCategoryCommission(cat.id, Number(editCommissionVal))}
                          className="px-2 py-0.5 bg-[#17345C] text-[#FFF9F0] text-[10px] font-bold rounded cursor-pointer hover:bg-[#142C4E]"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatCommissionId(null)}
                          className="text-slate-400 hover:text-slate-700 text-xs px-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF9F0] border border-[#E8D7B7] text-[#B88732] text-[10px] font-mono font-bold shadow-xs">
                        <span>Commission: {cat.commission_percentage != null ? cat.commission_percentage : '20'}%</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatCommissionId(cat.id);
                            setEditCommissionVal(String(cat.commission_percentage != null ? cat.commission_percentage : '20'));
                          }}
                          className="p-0.5 text-[#B88732] hover:text-[#17345C] rounded cursor-pointer"
                          title="Click to edit category commission percentage"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    {/* Full Edit Category Button */}
                    <button
                      type="button"
                      onClick={() => handleOpenEditCategory(cat)}
                      className="px-2.5 py-1 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] text-[#17345C] hover:bg-[#D9B66F]/15 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                      title="Edit Category Details, Display Order & Cover Image"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#B88732]" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAddingSubCatParentId(addingSubCatParentId === cat.id ? null : cat.id);
                        setNewSubCatName('');
                        setNewSubCatSlug('');
                      }}
                      className="text-xs text-[#17345C] font-semibold hover:text-[#B88732] flex items-center gap-1 px-2 py-1 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#B88732]" />
                      Add Sub
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat)}
                      className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 border border-rose-200 cursor-pointer transition-colors"
                      title="Delete Category"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Sub-category Creator */}
                {addingSubCatParentId === cat.id && (
                  <div className="p-3 bg-white rounded-xl border border-[#D9B66F] flex items-center gap-2 animate-fadeIn">
                    <input
                      type="text"
                      placeholder="Sub-category name (e.g. Solitaires)"
                      value={newSubCatName}
                      onChange={(e) => handleSubCatNameChange(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#FFF9F0] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#D9B66F]"
                    />
                    <button
                      onClick={() => handleCreateSubCategory(cat.id)}
                      className="btn-gold-luxury px-3 py-1.5 rounded-lg text-xs font-bold uppercase"
                    >
                      Save Sub-category
                    </button>
                    <button
                      onClick={() => setAddingSubCatParentId(null)}
                      className="p-1.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Subcategory Chips */}
                <div className="pl-6 pt-1 flex flex-wrap gap-2">
                  {cat.subcategories.length === 0 ? (
                    <span className="text-[11px] text-[#687386] italic">No subcategories created yet.</span>
                  ) : (
                    cat.subcategories.map((sub) => (
                      <span
                        key={sub.id}
                        className="px-3.5 py-1.5 rounded-xl bg-white border border-[#E8D7B7] text-[#17345C] text-xs shadow-xs flex items-center gap-2 group hover:border-[#D9B66F] transition-all"
                      >
                        <span className="font-semibold">{sub.name}</span>
                        <span className="text-[10px] font-mono text-[#B88732]">({sub.product_count})</span>
                        <button
                          onClick={() => handleDeleteSubCategory(sub, cat)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 font-bold transition-all cursor-pointer"
                          title={`Delete Sub-category "${sub.name}"`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top-Level New Category Drawer */}
      {showAddCategoryDrawer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl p-6 overflow-y-auto space-y-6 animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
              <h3 className="font-serif text-lg font-bold text-[#17243B]">Create Top-Level Category</h3>
              <button onClick={() => setShowAddCategoryDrawer(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {catSubmitError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {catSubmitError}
              </div>
            )}

            <form onSubmit={handleCreateTopCategory} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => handleCatNameChange(e.target.value)}
                  placeholder="e.g. Nose Pins"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Slug (URL Keyword)</label>
                <input
                  type="text"
                  value={newCatSlug}
                  onChange={(e) => setNewCatSlug(e.target.value)}
                  placeholder="nose-pins"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Display Order (Homepage Priority)</label>
                <input
                  type="number"
                  value={newCatDisplayOrder}
                  onChange={(e) => setNewCatDisplayOrder(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Determines card sequence on Homepage showcase (1 = first, 2 = second, etc.).
                </span>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Tagline</label>
                <input
                  type="text"
                  value={newCatTagline}
                  onChange={(e) => setNewCatTagline(e.target.value)}
                  placeholder="e.g. Solitaires, Bands & Halos"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">
                  Category Cover Image
                </label>
                <p className="text-xs text-slate-500 mb-2">
                  Upload high-resolution category banner/thumbnail (PNG, JPG, WEBP).
                </p>

                {newCatImagePreview ? (
                  <div className="relative group rounded-2xl border-2 border-dashed border-[#C9A227]/40 bg-[#0F1422] p-3 overflow-hidden shadow-md">
                    <div className="w-full h-40 rounded-xl overflow-hidden bg-gradient-to-b from-[#1E2538] to-[#0A0D14] flex items-center justify-center relative">
                      <img
                        src={newCatImagePreview}
                        alt="Category preview"
                        className="w-full h-full object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)] transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=400&q=80';
                        }}
                      />
                      {newCatImageFile && (
                        <div className="absolute top-2 left-2 px-2.5 py-1 rounded-full bg-[#C9A227] text-white text-[11px] font-bold tracking-wide shadow-md flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Ready to upload: {newCatImageFile.name.length > 20 ? newCatImageFile.name.substring(0, 18) + '...' : newCatImageFile.name}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#C9A227]/10 hover:bg-[#C9A227]/20 text-[#C9A227] text-xs font-semibold border border-[#C9A227]/30 transition-all">
                        <UploadCloud className="w-4 h-4" />
                        <span>{newCatImageFile ? 'Change File' : 'Upload New Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/jpg,image/svg+xml"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setNewCatImageFile(file);
                              setNewCatImagePreview(URL.createObjectURL(file));
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setNewCatImageFile(null);
                          setNewCatImagePreview(null);
                          setNewCatImageUrl('');
                        }}
                        className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold border border-red-200 transition-all flex items-center gap-1"
                        title="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="cursor-pointer block border-2 border-dashed border-[#D1D5DB] hover:border-[#C9A227] bg-[#FAF9F5] hover:bg-[#F3EFE6]/40 rounded-2xl p-6 text-center transition-all group">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/jpg,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setNewCatImageFile(file);
                          setNewCatImagePreview(URL.createObjectURL(file));
                        }
                      }}
                    />
                    <div className="w-12 h-12 rounded-full bg-[#C9A227]/10 group-hover:bg-[#C9A227]/20 text-[#C9A227] flex items-center justify-center mx-auto mb-2 transition-all">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <span className="text-xs font-bold text-[#17243B] block">
                      Click to upload category image
                    </span>
                    <span className="text-[11px] text-slate-500 mt-1 block">
                      Drag and drop PNG, JPG, or WEBP (Max 10MB)
                    </span>
                  </label>
                )}

                <details className="mt-2 text-xs text-slate-500 group">
                  <summary className="cursor-pointer hover:text-[#C9A227] font-medium inline-flex items-center gap-1">
                    <span>Or use an image web link (optional)</span>
                  </summary>
                  <div className="mt-2 pl-2 border-l-2 border-slate-200">
                    <input
                      type="url"
                      value={newCatImageUrl}
                      onChange={(e) => {
                        setNewCatImageUrl(e.target.value);
                        if (!newCatImageFile && e.target.value) {
                          setNewCatImagePreview(e.target.value);
                        }
                      }}
                      placeholder="https://images.unsplash.com/..."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>
                </details>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Platform Commission Rate (%) *</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  required
                  value={newCatCommission}
                  onChange={(e) => setNewCatCommission(e.target.value)}
                  placeholder="e.g. 20.00"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] font-mono font-bold focus:outline-none focus:border-[#C9A227]"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Deducted dynamically from staff uploads in this category (e.g. Rings: 20%, Necklaces: 25%).
                </span>
              </div>

              <div className="pt-4 flex justify-end gap-2 border-t border-[#E8D7B7]">
                <button
                  type="button"
                  onClick={() => setShowAddCategoryDrawer(false)}
                  className="px-4 py-2 rounded-xl border border-[#E8D7B7] text-[#17243B]"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-gold-luxury px-5 py-2 rounded-xl text-xs font-bold uppercase">
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Top-Level Edit Category Drawer */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl p-6 overflow-y-auto space-y-6 animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
              <div>
                <span className="text-[10px] font-mono uppercase text-[#C9A227] font-bold">Category #{editingCategory.id}</span>
                <h3 className="font-serif text-lg font-bold text-[#17243B]">Edit Category</h3>
              </div>
              <button onClick={() => setEditingCategory(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {editCatError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {editCatError}
              </div>
            )}

            <form onSubmit={handleSaveEditCategory} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  placeholder="e.g. Rings"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Slug (URL Keyword)</label>
                <input
                  type="text"
                  value={editCatSlug}
                  onChange={(e) => setEditCatSlug(e.target.value)}
                  placeholder="rings"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Display Order (Homepage Priority)</label>
                <input
                  type="number"
                  value={editCatDisplayOrder}
                  onChange={(e) => setEditCatDisplayOrder(Number(e.target.value))}
                  placeholder="1, 2, 3..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Determines the card sequence on the Homepage showcase. Change to 1, 2, 3 to reorder categories live!
                </span>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Tagline</label>
                <input
                  type="text"
                  value={editCatTagline}
                  onChange={(e) => setEditCatTagline(e.target.value)}
                  placeholder="e.g. Solitaires, Bands & Halos"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">
                  Category Cover Image
                </label>
                <p className="text-xs text-slate-500 mb-2">
                  Upload high-resolution category banner/thumbnail (PNG, JPG, WEBP).
                </p>

                {editCatImagePreview ? (
                  <div className="relative group rounded-2xl border-2 border-dashed border-[#C9A227]/40 bg-[#0F1422] p-3 overflow-hidden shadow-md">
                    <div className="w-full h-44 rounded-xl overflow-hidden bg-gradient-to-b from-[#1E2538] to-[#0A0D14] flex items-center justify-center relative">
                      <img
                        src={editCatImagePreview}
                        alt="Category preview"
                        className="w-full h-full object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)] transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=400&q=80';
                        }}
                      />
                      {editCatImageFile ? (
                        <div className="absolute top-2 left-2 px-2.5 py-1 rounded-full bg-[#C9A227] text-white text-[11px] font-bold tracking-wide shadow-md flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Ready to upload: {editCatImageFile.name.length > 20 ? editCatImageFile.name.substring(0, 18) + '...' : editCatImageFile.name}
                        </div>
                      ) : (
                        <div className="absolute top-2 left-2 px-2.5 py-1 rounded-full bg-slate-800/80 backdrop-blur text-slate-200 text-[10px] font-medium tracking-wide shadow border border-white/10">
                          Current Category Image
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#C9A227]/10 hover:bg-[#C9A227]/20 text-[#C9A227] text-xs font-semibold border border-[#C9A227]/30 transition-all">
                        <UploadCloud className="w-4 h-4" />
                        <span>{editCatImageFile ? 'Change File' : 'Upload New Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/jpg,image/svg+xml"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setEditCatImageFile(file);
                              setEditCatImagePreview(URL.createObjectURL(file));
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setEditCatImageFile(null);
                          setEditCatImagePreview(null);
                          setEditCatImageUrl('');
                        }}
                        className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold border border-red-200 transition-all flex items-center gap-1"
                        title="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="cursor-pointer block border-2 border-dashed border-[#D1D5DB] hover:border-[#C9A227] bg-[#FAF9F5] hover:bg-[#F3EFE6]/40 rounded-2xl p-6 text-center transition-all group">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/jpg,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setEditCatImageFile(file);
                          setEditCatImagePreview(URL.createObjectURL(file));
                        }
                      }}
                    />
                    <div className="w-12 h-12 rounded-full bg-[#C9A227]/10 group-hover:bg-[#C9A227]/20 text-[#C9A227] flex items-center justify-center mx-auto mb-2 transition-all">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <span className="text-xs font-bold text-[#17243B] block">
                      Click to upload category image
                    </span>
                    <span className="text-[11px] text-slate-500 mt-1 block">
                      Drag and drop PNG, JPG, or WEBP (Max 10MB)
                    </span>
                  </label>
                )}

                <details className="mt-2 text-xs text-slate-500 group">
                  <summary className="cursor-pointer hover:text-[#C9A227] font-medium inline-flex items-center gap-1">
                    <span>Or use an image web link (optional)</span>
                  </summary>
                  <div className="mt-2 pl-2 border-l-2 border-slate-200">
                    <input
                      type="url"
                      value={editCatImageUrl}
                      onChange={(e) => {
                        setEditCatImageUrl(e.target.value);
                        if (!editCatImageFile && e.target.value) {
                          setEditCatImagePreview(e.target.value);
                        }
                      }}
                      placeholder="https://images.unsplash.com/..."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white border border-[#E8D7B7] focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>
                </details>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Platform Commission Rate (%) *</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  required
                  value={editCatCommission}
                  onChange={(e) => setEditCatCommission(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] font-mono font-bold focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div className="pt-4 flex justify-end gap-2 border-t border-[#E8D7B7]">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="px-4 py-2 rounded-xl border border-[#E8D7B7] text-[#17243B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingCat}
                  className="btn-gold-luxury px-5 py-2 rounded-xl text-xs font-bold uppercase disabled:opacity-50"
                >
                  {isUpdatingCat ? 'Saving...' : 'Update Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4-STEP ADD PRODUCT STEPPER MODAL */}
      {showProductStepper && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white border border-[#E8D7B7] rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl space-y-6 text-[#17243B] max-h-[90vh] overflow-y-auto relative animate-fadeIn">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#09112B] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider">
                  Create-Then-Attach Stepper
                </span>
                <h2 className="font-serif text-xl font-bold text-[#17243B] tracking-tight mt-1">
                  Publish New Jewellery CAD Product
                </h2>
              </div>
              <button
                disabled={isSubmitting}
                onClick={() => setShowProductStepper(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stepper Progress Bar */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs font-mono">
              {[
                { num: 1, label: '1. Basic Details' },
                { num: 2, label: '2. Specs & Pricing' },
                { num: 3, label: '3. Media & CAD Files' },
                { num: 4, label: '4. Review & Publish' },
              ].map((step) => (
                <div
                  key={step.num}
                  className={`py-2 rounded-xl border transition-all ${
                    currentStep === step.num
                      ? 'bg-[#09112B] text-[#F5E7A3] border-[#D4AF37] font-bold shadow-md'
                      : currentStep > step.num
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  {step.label}
                </div>
              ))}
            </div>

            {/* Submit Error Banner */}
            {submitError && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
                <button onClick={() => setSubmitError(null)} className="text-rose-700 underline font-bold">
                  Dismiss
                </button>
              </div>
            )}

            {/* STEP 1: Basic Details */}
            {currentStep === 1 && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="font-semibold text-[#17243B] block mb-1">Product Title *</label>
                  <input
                    type="text"
                    required
                    value={prodTitle}
                    onChange={(e) => setProdTitle(e.target.value)}
                    placeholder="e.g. Royal Nizam Solitaire Emerald Ring"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Top Category *</label>
                    <select
                      value={selectedParentCatId}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSelectedParentCatId(val);
                        setSelectedSubCatId('');
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                    >
                      <option value="">Select Top Category...</option>
                      {parentCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Sub-category</label>
                    <select
                      disabled={!selectedParentCatId}
                      value={selectedSubCatId}
                      onChange={(e) => setSelectedSubCatId(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none disabled:opacity-50"
                    >
                      <option value="">Select Sub-category (Optional)...</option>
                      {activeSubcategories.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Design Style Tags */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-[#17243B]">Design Style Tags</label>
                    <button
                      type="button"
                      onClick={() => setShowAddStyleInput(!showAddStyleInput)}
                      className="text-[#17345C] font-semibold text-[11px] hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> + New Style
                    </button>
                  </div>

                  {showAddStyleInput && (
                    <div className="p-2 mb-2 bg-[#FAF9F5] rounded-xl border border-[#C9A227]/40 flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="e.g. Filigree Art"
                        value={newStyleName}
                        onChange={(e) => setNewStyleName(e.target.value)}
                        className="flex-1 px-3 py-1 rounded-lg bg-white border border-[#E8D7B7] text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleInlineCreateStyle}
                        className="btn-gold-luxury px-3 py-1 rounded-lg text-xs font-bold uppercase"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {designStyles.map((style) => {
                      const isSelected = selectedStyleIds.includes(style.id);
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setSelectedStyleIds(selectedStyleIds.filter((id) => id !== style.id));
                            } else {
                              setSelectedStyleIds([...selectedStyleIds, style.id]);
                            }
                          }}
                          className={`px-3 py-1 rounded-xl text-xs border transition-all ${
                            isSelected
                              ? 'bg-[#09112B] text-[#F5E7A3] border-[#D4AF37] font-bold shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {style.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[#17243B] block mb-1">Short Description *</label>
                  <textarea
                    rows={3}
                    required
                    value={prodDescription}
                    onChange={(e) => setProdDescription(e.target.value)}
                    placeholder="Technical description of CAD model, stone settings, azures, metal tolerances..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                  />
                </div>

                <div className="flex items-center gap-6 pt-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={isBestseller}
                      onChange={(e) => setIsBestseller(e.target.checked)}
                      className="rounded border-[#E8D7B7] text-[#C9A227] focus:ring-0"
                    />
                    <span>Mark as Bestseller</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={isNew}
                      onChange={(e) => setIsNew(e.target.checked)}
                      className="rounded border-[#E8D7B7] text-[#C9A227] focus:ring-0"
                    />
                    <span>Mark with "NEW" Badge</span>
                  </label>
                </div>
              </div>
            )}

            {/* STEP 2: Specs & Pricing */}
            {currentStep === 2 && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Standard Price ($) *</label>
                    <input
                      type="number"
                      required
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      placeholder="250.00"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Compare-at Price ($)</label>
                    <input
                      type="number"
                      value={prodComparePrice}
                      onChange={(e) => setProdComparePrice(e.target.value)}
                      placeholder="350.00 (Must be greater than Price)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Metal Weight (Grams)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={prodMetalWeight}
                      onChange={(e) => setProdMetalWeight(e.target.value)}
                      placeholder="e.g. 14.50"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Stone Count</label>
                    <input
                      type="number"
                      value={prodStoneCount}
                      onChange={(e) => setProdStoneCount(e.target.value)}
                      placeholder="24"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Ring Size / Dimensions</label>
                    <input
                      type="text"
                      value={prodDimensions}
                      onChange={(e) => setProdDimensions(e.target.value)}
                      placeholder="US 7 (17.3mm) / 22 x 18 mm"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-[#17243B] block mb-1">Tolerance Spec</label>
                    <input
                      type="text"
                      value={prodTolerance}
                      onChange={(e) => setProdTolerance(e.target.value)}
                      placeholder="±0.01 mm"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Media & CAD Files Upload */}
            {currentStep === 3 && (
              <div className="space-y-5 text-xs">
                {/* Images Upload Section */}
                <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#E8D7B7] space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-[#09112B]">Product Photos & Render Gallery</label>
                    <span className="text-[10px] font-mono text-slate-500">Select primary image</span>
                  </div>

                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleImageFileSelect}
                    className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#09112B] file:text-[#F5E7A3] hover:file:bg-[#122254]"
                  />

                  <div className="grid grid-cols-4 gap-3 pt-2">
                    {imageFiles.map((img, idx) => (
                      <div
                        key={idx}
                        className={`relative rounded-xl overflow-hidden border-2 aspect-square group ${
                          img.isPrimary ? 'border-[#C9A227] shadow-md' : 'border-slate-200'
                        }`}
                      >
                        <img src={img.previewUrl} alt="preview" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setPrimaryImage(idx)}
                          className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            img.isPrimary ? 'bg-[#C9A227] text-black' : 'bg-black/60 text-white hover:bg-black'
                          }`}
                        >
                          {img.isPrimary ? 'PRIMARY' : 'Set Primary'}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImageFile(idx)}
                          className="absolute top-1 right-1 p-1 rounded-full bg-rose-600 text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* CAD Deliverable Files Section */}
                <div className="p-4 rounded-2xl bg-[#09112B] text-white space-y-3 border border-[#D4AF37]/30">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#D4AF37]" />
                    <span className="font-serif font-bold text-sm text-[#F5E7A3]">
                      Production CAD Deliverable Attachments
                    </span>
                  </div>
                  <p className="text-[11px] text-[#C9C2A6]">
                    These files are served via authenticated, purchase-verified endpoints. They are never publicly accessible.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#F5E7A3]">
                        <FileCode className="w-4 h-4 text-[#D4AF37]" /> .3DM (Rhino) File
                      </div>
                      <input
                        type="file"
                        accept=".3dm"
                        onChange={(e) => setFile3dm(e.target.files?.[0] || null)}
                        className="w-full text-[11px] text-slate-300"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#F5E7A3]">
                        <Box className="w-4 h-4 text-emerald-400" /> .STL Print File
                      </div>
                      <input
                        type="file"
                        accept=".stl"
                        onChange={(e) => setFileStl(e.target.files?.[0] || null)}
                        className="w-full text-[11px] text-slate-300"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#F5E7A3]">
                        <Sparkles className="w-4 h-4 text-amber-400" /> Render Image File
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setFileRender(e.target.files?.[0] || null)}
                        className="w-full text-[11px] text-slate-300"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#F5E7A3]">
                        <Eye className="w-4 h-4 text-blue-400" /> 360° Video File
                      </div>
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => setFileVideo(e.target.files?.[0] || null)}
                        className="w-full text-[11px] text-slate-300"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: Review & Publish */}
            {currentStep === 4 && (
              <div className="space-y-4 text-xs">
                <div className="p-5 rounded-2xl bg-[#FAF9F5] border border-[#E8D7B7] space-y-3">
                  <h4 className="font-serif font-bold text-base text-[#09112B]">Product Card Summary Preview</h4>
                  <div className="grid grid-cols-2 gap-4 text-xs font-mono">
                    <div>
                      <span className="text-slate-500 block text-[10px]">TITLE</span>
                      <strong className="text-sm font-serif">{prodTitle || 'Untitled Product'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">PRICE</span>
                      <strong className="text-sm text-emerald-700">${prodPrice}</strong>
                      {prodComparePrice && <span className="line-through text-slate-400 ml-2">${prodComparePrice}</span>}
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">IMAGES ATTACHED</span>
                      {imageFiles.length} file(s)
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">CAD FILES ATTACHED</span>
                      {[file3dm && '3DM', fileStl && 'STL', fileRender && 'Render', fileVideo && 'Video'].filter(Boolean).join(', ') || 'None'}
                    </div>
                  </div>
                </div>

                {isSubmitting && (
                  <div className="p-4 rounded-xl bg-[#09112B] text-[#F5E7A3] border border-[#D4AF37] flex items-center gap-3 animate-pulse">
                    <div className="w-5 h-5 border-2 border-[#D4AF37] border-t-transparent rounded-full animate-spin" />
                    <span className="font-mono text-xs">{uploadProgressText}</span>
                  </div>
                )}
              </div>
            )}

            {/* Stepper Footer Action Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-[#E8D7B7]">
              {currentStep > 1 ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setCurrentStep(currentStep - 1)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 flex items-center gap-1 font-semibold"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
              ) : <div />}

              {currentStep < 4 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (currentStep === 1 && (!prodTitle || (!selectedParentCatId && !selectedSubCatId))) {
                      alert('Please fill out Product Title and select a Category.');
                      return;
                    }
                    if (currentStep === 2 && !prodPrice) {
                      alert('Please enter a valid Price.');
                      return;
                    }
                    setCurrentStep(currentStep + 1);
                  }}
                  className="btn-gold-luxury px-5 py-2.5 rounded-xl font-bold uppercase text-xs flex items-center gap-1.5"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFinalPublish}
                  className="btn-gold-luxury px-6 py-3 rounded-xl font-extrabold uppercase text-xs tracking-wider shadow-lg flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4 fill-[#0B1330]" />
                  <span>Publish Product Live</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      <ProductModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSuccess={(updated) => {
          showToast(`Product "${updated?.title || 'Design'}" updated.`);
          loadData();
        }}
        product={editingProduct}
        categories={categories}
        designStyles={designStyles}
        onNewStyleCreated={(newStyle) => setDesignStyles((prev) => [...prev, newStyle])}
      />
    </div>
  );
};
