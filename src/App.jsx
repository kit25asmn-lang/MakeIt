import { StoreProvider } from './context/StoreContext';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { PremadeSection } from './components/PremadeSection';
import { Customizer } from './components/Customizer';
import { FitVisualizer3D } from './components/FitVisualizer3D';
import { HowItWorks } from './components/HowItWorks';
import { Footer } from './components/Footer';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { EmailAuthModal } from './components/EmailAuthModal';
import { OrderTrackerModal } from './components/OrderTrackerModal';
import { UserProfileDrawer } from './components/UserProfileDrawer';
import { PrivateAdminPage } from './components/PrivateAdminPage';
import { Toast } from './components/Toast';

const PRIVATE_ADMIN_PATHS = ['/studio-admin', '/studio-login'];

function isPrivateAdminRoute() {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.replace(/\/+$/, '');
  return PRIVATE_ADMIN_PATHS.includes(p);
}

export default function App() {
  const isPrivateAdmin = isPrivateAdminRoute();

  if (isPrivateAdmin) {
    return (
      <StoreProvider>
        <PrivateAdminPage />
        <Toast />
      </StoreProvider>
    );
  }

  return (
    <StoreProvider>
      <div className="min-h-screen flex flex-col bg-[#09090B] text-[#FAFAFA]">
        <a
          href="#fit-visualizer"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-full focus:bg-white focus:text-[#09090B] focus:text-xs focus:font-semibold"
        >
          Skip to 3D Studio
        </a>

        <Navbar />

        <main className="flex-1">
          <FitVisualizer3D />
          <PremadeSection />
          <Customizer />
          <HowItWorks />
        </main>

        <Footer />
        <ProductDetailModal />
        <CartDrawer />
        <EmailAuthModal />
        <OrderTrackerModal />
        <UserProfileDrawer />
        <Toast />
      </div>
    </StoreProvider>
  );
}
