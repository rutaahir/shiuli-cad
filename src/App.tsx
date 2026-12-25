import React, { useState, useEffect } from 'react';
import { PageId, Product, CartItem } from './types';
import { AuthProvider, useAuth } from './context/AuthContext';

// Global Components

import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { AuthModal } from './components/AuthModal';
import { QuickViewModal } from './components/QuickViewModal';
import { FirstLoadScreen } from './components/motion/FirstLoadScreen';
import { PageTransition } from './components/motion/PageTransition';
import { BackgroundAnimations } from './components/motion/BackgroundAnimations';
import { OTPVerificationModal } from './components/delivery/OTPVerificationModal';
import { sendOtpEmail } from './services/emailService';
import { api } from './services/api';

// Pages
import { HomePage } from './pages/HomePage';
import { CollectionsPage } from './pages/CollectionsPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CustomDesignPage } from './pages/CustomDesignPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { GalleryPage } from './pages/GalleryPage';
import { AboutPage } from './pages/AboutPage';
import { BlogPage } from './pages/BlogPage';
import { ContactPage } from './pages/ContactPage';
import { ClientDashboardPage } from './pages/ClientDashboardPage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import { StaffPortalPage } from './pages/StaffPortalPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { SecureDownloadPage } from './pages/SecureDownloadPage';
import { PublicPreviewPage } from './pages/PublicPreviewPage';

// Restructure New Pages
import { ServiceLandingPage } from './pages/ServiceLandingPage';
import { FileEditingPage } from './pages/FileEditingPage';
import { AIJewelleryPage } from './pages/AIJewelleryPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { PricingPage } from './pages/PricingPage';

import { FloatingQuickMenu } from './components/FloatingQuickMenu';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';

import { CheckCircle2, X } from 'lucide-react';

const DEFAULT_PRODUCT_ID = 'scs-ring-01';

// URL Routing Helper
function getInitialRouteState() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const searchParams = new URLSearchParams(window.location.search);
  const tab = searchParams.get('tab') || undefined;

  if (path === '/admin') {
    return {
      page: 'admin' as PageId,
      tab,
      category: 'all',
      productId: DEFAULT_PRODUCT_ID,
      customProductId: undefined,
      serviceSlug: undefined,
    };
  }

  if (path === '/staff-portal') {
    return {
      page: 'staff-portal' as PageId,
      tab,
      category: 'all',
      productId: DEFAULT_PRODUCT_ID,
      customProductId: undefined,
      serviceSlug: undefined,
    };
  }

  if (path === '/collections') {
    return {
      page: 'collections' as PageId,
      tab: undefined,
      category: searchParams.get('category') || 'all',
      productId: DEFAULT_PRODUCT_ID,
      customProductId: undefined,
      serviceSlug: undefined,
    };
  }

  if (path.startsWith('/product/')) {
    const pId = path.replace('/product/', '');
    return {
      page: 'product-detail' as PageId,
      tab: undefined,
      category: 'all',
      productId: pId || DEFAULT_PRODUCT_ID,
      customProductId: undefined,
      serviceSlug: undefined,
    };
  }

  if (path === '/custom-design') {
    return {
      page: 'custom-design' as PageId,
      tab: undefined,
      category: 'all',
      productId: DEFAULT_PRODUCT_ID,
      customProductId: searchParams.get('product') || undefined,
      serviceSlug: undefined,
    };
  }

  if (path === '/file-editing') {
    return { page: 'file-editing' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  }

  if (path === '/ai-jewellery') {
    return { page: 'ai-jewellery' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  }

  if (path === '/portfolio') {
    return { page: 'portfolio' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  }

  if (path === '/pricing') {
    return { page: 'pricing' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  }

  if (path === '/cad-services' || path === '/cad-service' || path.startsWith('/cad-services/') || path.startsWith('/service/')) {
    let slug: string | undefined = undefined;
    if (path.startsWith('/cad-services/')) {
      slug = path.replace('/cad-services/', '');
    } else if (path.startsWith('/service/')) {
      slug = path.replace('/service/', '');
    }
    return {
      page: 'cad-service' as PageId,
      tab: undefined,
      category: 'all',
      productId: DEFAULT_PRODUCT_ID,
      customProductId: undefined,
      serviceSlug: slug,
    };
  }

  if (path === '/login') return { page: 'login' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/register') return { page: 'register' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/forgot-password') return { page: 'forgot-password' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/how-it-works') return { page: 'how-it-works' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/gallery') return { page: 'gallery' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/about') return { page: 'about' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/blog') return { page: 'blog' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path === '/contact') return { page: 'contact' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path.startsWith('/download/')) return { page: 'secure-download' as PageId, tab: undefined, category: 'all', productId: DEFAULT_PRODUCT_ID, customProductId: undefined, serviceSlug: undefined };
  if (path.startsWith('/p/')) {
    const previewOrderId = path.replace('/p/', '').replace(/\/$/, '');
    return { page: 'public-preview' as PageId, tab: undefined, category: 'all', productId: previewOrderId || '0', customProductId: undefined, serviceSlug: undefined };
  }
  if (path === '/account' || path === '/dashboard') {
    const savedTab = typeof window !== 'undefined' ? localStorage.getItem('shiuli_client_active_tab') || undefined : undefined;
    return {
      page: 'account' as PageId,
      tab: tab || savedTab,
      category: 'all',
      productId: DEFAULT_PRODUCT_ID,
      customProductId: undefined,
      serviceSlug: undefined,
    };
  }

  return {
    page: 'home' as PageId,
    tab: undefined,
    category: 'all',
    productId: DEFAULT_PRODUCT_ID,
    customProductId: undefined,
    serviceSlug: undefined,
  };
}

function MainApp() {
  const initialRoute = getInitialRouteState();
  const { isLoggedIn, user, isLoading, requireAuth, openAuthModal } = useAuth();

  // Navigation State
  const [currentPage, setCurrentPage] = useState<PageId>(initialRoute.page);
  const isAuthPage = ['login', 'register', 'forgot-password'].includes(currentPage);
  const [initialSubTab, setInitialSubTab] = useState<string | undefined>(initialRoute.tab);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialRoute.productId);
  const [customRequestProductId, setCustomRequestProductId] = useState<string | undefined>(initialRoute.customProductId);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialRoute.category);
  const [selectedServiceSlug, setSelectedServiceSlug] = useState<string | undefined>(initialRoute.serviceSlug);

  // Cart State (Initialized empty for anonymous, saved per user)
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);

  // Wishlist State (Saved per user)
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  // Quick View Modal State
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  // Toast State
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // User-scoped persistent storage for Cart & Wishlist
  useEffect(() => {
    if (isLoggedIn && user) {
      const storedWishlist = localStorage.getItem(`shiuli_wishlist_${user.id}`);
      if (storedWishlist) {
        try { setWishlistIds(JSON.parse(storedWishlist)); } catch {}
      } else {
        setWishlistIds([]);
      }

      const storedCart = localStorage.getItem(`shiuli_cart_${user.id}`);
      if (storedCart) {
        try { setCartItems(JSON.parse(storedCart)); } catch {}
      }
    } else {
      setWishlistIds([]);
      setCartItems([]);
    }
  }, [isLoggedIn, user]);

  // Save wishlist to localStorage per user
  useEffect(() => {
    if (isLoggedIn && user) {
      localStorage.setItem(`shiuli_wishlist_${user.id}`, JSON.stringify(wishlistIds));
    }
  }, [wishlistIds, isLoggedIn, user]);

  // Save cart to localStorage per user
  useEffect(() => {
    if (isLoggedIn && user) {
      localStorage.setItem(`shiuli_cart_${user.id}`, JSON.stringify(cartItems));
    }
  }, [cartItems, isLoggedIn, user]);

  // Redirect unauthenticated users clicking a direct WhatsApp payment link to /login, then back to payment
  useEffect(() => {
    if (isLoading) return;
    const searchParams = new URLSearchParams(window.location.search);
    const hasPayParam = searchParams.has('pay_req') || searchParams.has('pay_edit');
    if (!isLoggedIn && currentPage === 'account' && hasPayParam) {
      sessionStorage.setItem('shiuli_post_login_redirect', window.location.pathname + window.location.search);
      setCurrentPage('login');
    }
  }, [isLoading, isLoggedIn, currentPage]);

  // Sync state with browser URL & handle back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const route = getInitialRouteState();
      setCurrentPage(route.page);
      if (route.tab) setInitialSubTab(route.tab);
      if (route.productId) setSelectedProductId(route.productId);
      if (route.customProductId) setCustomRequestProductId(route.customProductId);
      if (route.category) setSelectedCategory(route.category);
      if (route.serviceSlug) setSelectedServiceSlug(route.serviceSlug);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Handle Navigation with URL PushState
  const handleNavigate = (page: PageId | 'dashboard', extraId?: string, skipPushState?: boolean) => {
    const targetPage: PageId = (page as string) === 'dashboard' ? 'account' : (page as PageId);
    let url = '/';

    if (targetPage === 'home') {
      url = '/';
    } else if (targetPage === 'collections') {
      const cat = extraId || selectedCategory || 'all';
      url = cat !== 'all' ? `/collections?category=${encodeURIComponent(cat)}` : '/collections';
      setSelectedCategory(cat);
    } else if (targetPage === 'product-detail') {
      const pId = extraId || selectedProductId;
      url = `/product/${pId}`;
      if (extraId) setSelectedProductId(extraId);
    } else if (targetPage === 'custom-design') {
      url = extraId ? `/custom-design?product=${encodeURIComponent(extraId)}` : '/custom-design';
      if (extraId) setCustomRequestProductId(extraId);
    } else if (targetPage === 'file-editing') {
      url = '/file-editing';
    } else if (targetPage === 'ai-jewellery') {
      url = '/ai-jewellery';
    } else if (targetPage === 'portfolio') {
      url = '/portfolio';
    } else if (targetPage === 'pricing') {
      url = '/pricing';
    } else if (targetPage === 'cad-service') {
      const slug = extraId || selectedServiceSlug;
      url = slug ? `/cad-services/${slug}` : '/cad-services';
      setSelectedServiceSlug(slug);
    } else if (targetPage === 'login') {
      url = '/login';
    } else if (targetPage === 'register') {
      url = '/register';
    } else if (targetPage === 'forgot-password') {
      url = '/forgot-password';
    } else if (targetPage === 'how-it-works') {
      url = '/how-it-works';
    } else if (targetPage === 'gallery') {
      url = '/gallery';
    } else if (targetPage === 'about') {
      url = '/about';
    } else if (targetPage === 'blog') {
      url = '/blog';
    } else if (targetPage === 'contact') {
      url = '/contact';
    } else if (targetPage === 'account') {
      const currentTab = extraId || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null) || localStorage.getItem('shiuli_client_active_tab') || 'custom';
      const currentOrder = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('order') : null;
      const params = new URLSearchParams();
      if (currentTab) params.set('tab', currentTab);
      if (currentOrder) params.set('order', currentOrder);
      const qs = params.toString();
      url = qs ? `/account?${qs}` : '/account';
      if (currentTab) setInitialSubTab(currentTab);
    } else if (targetPage === 'admin') {
      url = extraId ? `/admin?tab=${encodeURIComponent(extraId)}` : '/admin';
      if (extraId) setInitialSubTab(extraId);
    } else if (targetPage === 'staff-portal') {
      url = extraId ? `/staff-portal?tab=${encodeURIComponent(extraId)}` : '/staff-portal';
      if (extraId) setInitialSubTab(extraId);
    }

    if (!skipPushState && (window.location.pathname + window.location.search) !== url) {
      window.history.pushState({ page: targetPage, extraId }, '', url);
    }

    setCurrentPage(targetPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // OTP Verification Modal State for Direct Add / Purchase
  const [globalOtpModalState, setGlobalOtpModalState] = useState<{
    isOpen: boolean;
    purchaseId: number;
    productTitle: string;
    maskedEmail: string;
  }>({
    isOpen: false,
    purchaseId: 0,
    productTitle: '',
    maskedEmail: '',
  });

  // Auth-Gated Shopping Bag Operations
  const handleAddToCart = (product: Product, license: 'standard' | 'commercial' = 'standard') => {
    requireAuth(
      () => {
        setCartItems((prev) => {
          const existingIndex = prev.findIndex(
            (item) => item.product.id === product.id && item.license === license
          );
          if (existingIndex > -1) {
            const updated = [...prev];
            updated[existingIndex].quantity += 1;
            return updated;
          }
          return [
            ...prev,
            {
              product,
              license,
              quantity: 1,
              price: license === 'commercial' ? Math.round(product.price * 1.8) : product.price,
            },
          ];
        });
        showToast(`Added "${product.title}" to your CAD File Bag!`);
        setCartOpen(true);
      },
      {
        intent: 'purchase',
        message: 'Sign in to add items to your CAD File Bag',
        productId: product.id,
      }
    );
  };

  const handleRemoveFromCart = (index: number) => {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateLicense = (index: number, license: 'standard' | 'commercial') => {
    setCartItems((prev) => {
      const updated = [...prev];
      if (updated[index]) {
        updated[index].license = license;
        updated[index].price =
          license === 'commercial'
            ? Math.round(updated[index].product.price * 1.8)
            : updated[index].product.price;
      }
      return updated;
    });
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  // Auth-Gated Wishlist Operations
  const handleToggleWishlist = (product: Product) => {
    requireAuth(
      () => {
        setWishlistIds((prev) => {
          const exists = prev.includes(product.id);
          if (exists) {
            showToast(`Removed "${product.title}" from Wishlist`);
            return prev.filter((id) => id !== product.id);
          } else {
            showToast(`Saved "${product.title}" to Wishlist`);
            return [...prev, product.id];
          }
        });
      },
      {
        intent: 'wishlist',
        message: 'Sign in to save this design to your wishlist',
        productId: product.id,
      }
    );
  };

  // Strict Route Guard for Admin
  if (currentPage === 'admin') {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-[#060B1E] flex flex-col items-center justify-center text-[#F5E7A3]">
          <div className="w-10 h-10 border-2 border-[#D4AF37] border-t-transparent rounded-full animate-spin mb-4" />
          <p className="font-serif text-sm tracking-wider uppercase">Verifying Authorization...</p>
        </div>
      );
    }
    const token = localStorage.getItem('shiuli_access_token');
    const refresh = localStorage.getItem('shiuli_refresh_token');
    const currentUser = user || (() => {
      try {
        const u = localStorage.getItem('shiuli_user');
        return u ? JSON.parse(u) : null;
      } catch {
        return null;
      }
    })();
    const authed = isLoggedIn || Boolean(token) || Boolean(refresh);
    if (!authed) {
      handleNavigate('login');
      return null;
    }
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'staff_manager' && !currentUser?.is_superuser) {
      handleNavigate('home');
      return null;
    }
    return <SuperAdminPage onNavigate={handleNavigate} initialTab={initialSubTab as any} />;
  }

  // Strict Route Guard for Staff Portal
  if (currentPage === 'staff-portal') {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-[#060B1E] flex flex-col items-center justify-center text-[#F5E7A3]">
          <div className="w-10 h-10 border-2 border-[#D4AF37] border-t-transparent rounded-full animate-spin mb-4" />
          <p className="font-serif text-sm tracking-wider uppercase">Verifying Authorization...</p>
        </div>
      );
    }
    const token = localStorage.getItem('shiuli_access_token');
    const refresh = localStorage.getItem('shiuli_refresh_token');
    const currentUser = user || (() => {
      try {
        const u = localStorage.getItem('shiuli_user');
        return u ? JSON.parse(u) : null;
      } catch {
        return null;
      }
    })();
    const authed = isLoggedIn || Boolean(token) || Boolean(refresh);
    if (!authed) {
      handleNavigate('login');
      return null;
    }
    if (currentUser?.role !== 'staff' && currentUser?.role !== 'admin' && !currentUser?.is_superuser) {
      handleNavigate('home');
      return null;
    }
    return <StaffPortalPage onNavigate={handleNavigate} onBackToMain={() => handleNavigate('home')} initialTab={initialSubTab as any} />;
  }

  return (
    <div className="min-h-screen bg-white text-[#17243B] font-sans relative overflow-x-clip">
      {/* First Visit / Hard Refresh Line-Draw Loader */}
      <FirstLoadScreen />



      {/* Global Luxury Background Animations */}
      <BackgroundAnimations />

      {/* Global Navigation Bar */}
      {!isAuthPage && (
        <Navbar
          activePage={currentPage}
          onNavigate={handleNavigate}
          cartCount={cartItems.reduce((acc, it) => acc + it.quantity, 0)}
          wishlistCount={wishlistIds.length}
          onOpenCart={() => setCartOpen(true)}
          onOpenAuth={() => handleNavigate('login')}
          isLoggedIn={isLoggedIn}
        />
      )}

      {/* Page Routing wrapped in snappy route transitions */}
      <main className="w-full">
        <PageTransition pageKey={currentPage}>
          {currentPage === 'home' && (
            <HomePage
              onNavigate={handleNavigate}
              onQuickView={(p) => setQuickViewProduct(p)}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              wishlistIds={wishlistIds}
            />
          )}

          {currentPage === 'collections' && (
            <CollectionsPage
              initialCategory={selectedCategory}
              onNavigate={handleNavigate}
              onQuickView={(p) => setQuickViewProduct(p)}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              wishlistIds={wishlistIds}
            />
          )}

          {currentPage === 'product-detail' && (
            <ProductDetailPage
              productId={selectedProductId}
              onNavigate={handleNavigate}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              isWishlisted={wishlistIds.includes(selectedProductId)}
            />
          )}

          {currentPage === 'custom-design' && (
            <CustomDesignPage
              initialProductId={customRequestProductId}
              onNavigate={handleNavigate}
            />
          )}

          {currentPage === 'login' && (
            <LoginPage
              onNavigate={handleNavigate}
              onSuccess={() => {
                const redirectUrl = sessionStorage.getItem('shiuli_post_login_redirect');
                if (redirectUrl) {
                  sessionStorage.removeItem('shiuli_post_login_redirect');
                  window.history.pushState({}, '', redirectUrl);
                  window.dispatchEvent(new PopStateEvent('popstate'));
                  return;
                }
                const userStr = localStorage.getItem('shiuli_user');
                let role = 'client';
                let isSuper = false;
                if (userStr) {
                  try {
                    const u = JSON.parse(userStr);
                    role = (u.role || 'client').toLowerCase();
                    isSuper = Boolean(u.is_superuser);
                  } catch {}
                }
                if (role === 'admin' || role === 'staff_manager' || isSuper) {
                  handleNavigate('admin');
                } else if (role === 'staff') {
                  handleNavigate('staff-portal');
                } else {
                  handleNavigate('account');
                }
              }}
            />
          )}

          {currentPage === 'register' && (
            <RegisterPage
              onNavigate={handleNavigate}
              onSuccess={() => {
                const redirectUrl = sessionStorage.getItem('shiuli_post_login_redirect');
                if (redirectUrl) {
                  sessionStorage.removeItem('shiuli_post_login_redirect');
                  window.history.pushState({}, '', redirectUrl);
                  window.dispatchEvent(new PopStateEvent('popstate'));
                  return;
                }
                handleNavigate('account');
              }}
            />
          )}

          {currentPage === 'file-editing' && (
            <FileEditingPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'ai-jewellery' && (
            <AIJewelleryPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'portfolio' && (
            <PortfolioPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'pricing' && (
            <PricingPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'cad-service' && (
            <ServiceLandingPage
              slug={selectedServiceSlug || 'master-jewellery-cad'}
              onNavigate={handleNavigate}
            />
          )}

          {currentPage === 'forgot-password' && (
            <ForgotPasswordPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'how-it-works' && (
            <HowItWorksPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'gallery' && (
            <GalleryPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'about' && (
            <AboutPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'blog' && (
            <BlogPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'contact' && (
            <ContactPage onNavigate={handleNavigate} />
          )}

          {currentPage === 'account' && (
            <ClientDashboardPage
              onNavigate={handleNavigate}
              userEmail={user?.email || localStorage.getItem('shiuli_contact_email') || ''}
              wishlistIds={wishlistIds}
              onRemoveWishlist={handleToggleWishlist}
              onAddToCart={handleAddToCart}
              initialTab={initialSubTab as any}
            />
          )}

          {currentPage === 'secure-download' && (
            <SecureDownloadPage />
          )}

          {currentPage === 'public-preview' && (
            <PublicPreviewPage orderId={selectedProductId} onNavigate={handleNavigate} />
          )}
        </PageTransition>

      </main>

      {/* Master Site Footer */}
      {isAuthPage ? (
        <footer className="w-full py-4 px-3 sm:px-6 lg:px-20 xl:px-28 text-center text-xs text-slate-400 border-t border-[#D6AD62]/20 bg-[#0A1628] relative z-20">
          <span className="tracking-wide">
            © 2026 SHIULI ALL RIGHTS RESERVED DEVELOPED BY{' '}
            <a
              href="https://technoadviser.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#D6AD62] hover:text-[#E8D7B7] font-semibold underline underline-offset-2 transition-colors"
            >
              TECHNOADVISER
            </a>
          </span>
        </footer>
      ) : (
        <Footer onNavigate={handleNavigate} />
      )}

      {/* Slide-over Cart Drawer */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        onRemoveItem={handleRemoveFromCart}
        onUpdateLicense={handleUpdateLicense}
        onClearCart={handleClearCart}
        onNavigate={handleNavigate}
      />

      {/* Quick View Modal */}
      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={handleAddToCart}
        onToggleWishlist={handleToggleWishlist}
        isWishlisted={quickViewProduct ? wishlistIds.includes(quickViewProduct.id) : false}
        onNavigateToDetail={(id) => {
          setSelectedProductId(id);
          setCurrentPage('product-detail');
          setQuickViewProduct(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Client Atelier Authentication Modal */}
      <AuthModal />

      {/* Floating Quick Menu + Scroll-to-Top */}
      {!isAuthPage && <FloatingQuickMenu onNavigate={handleNavigate} currentPage={currentPage} />}

      {/* PWA App Install Prompt for Customers */}
      {!isAuthPage && currentPage !== 'admin' && currentPage !== 'staff-portal' && <PWAInstallPrompt />}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-[#080E24] border border-[#D4AF37]/50 text-[#FAF8F3] text-xs shadow-2xl animate-in slide-in-from-bottom duration-300">
          <CheckCircle2 className="w-4 h-4 text-[#D4AF37] flex-shrink-0" />
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="ml-2 text-[#C9C2A6] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Global OTP Verification Modal for Direct ADD / Purchase */}
      <OTPVerificationModal
        isOpen={globalOtpModalState.isOpen}
        onClose={() => setGlobalOtpModalState(prev => ({ ...prev, isOpen: false }))}
        purchaseId={globalOtpModalState.purchaseId}
        productTitle={globalOtpModalState.productTitle}
        maskedEmail={globalOtpModalState.maskedEmail}
        onVerifiedSuccess={() => {
          setGlobalOtpModalState(prev => ({ ...prev, isOpen: false }));
          handleNavigate('account');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
