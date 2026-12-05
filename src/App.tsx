import { lazy, Suspense, useEffect, useState } from 'react';
import { Footer, Header } from './components/Header';
import { HelpDialog } from './components/HelpDialog';
import { ToastProvider } from './components/Toast';
import { Checkout } from './pages/Checkout';
import { ChoosePaper } from './pages/ChoosePaper';
import { Design } from './pages/Design';
import { Recipients } from './pages/Recipients';
import { ThankYou } from './pages/ThankYou';
import { ShopProvider, useShop } from './state/shop';

// The admin page (and the plotting code and pen fonts it needs) loads only when someone opens it.
const Admin = lazy(() => import('./pages/Admin'));

const isAdminHash = () => window.location.hash.startsWith('#/admin');

function useAdminRoute() {
  const [admin, setAdmin] = useState(isAdminHash);
  useEffect(() => {
    const onHash = () => setAdmin(isAdminHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return admin;
}

function Shell() {
  const { state } = useShop();
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [state.step]);

  let page;
  switch (state.step) {
    case 'recipients':
      page = <Recipients />;
      break;
    case 'design':
      page = <Design />;
      break;
    case 'checkout':
      page = <Checkout />;
      break;
    case 'done':
      page = <ThankYou />;
      break;
    default:
      page = <ChoosePaper />;
  }

  return (
    <div className="app">
      <Header onHelp={() => setHelpOpen(true)} />
      <main className="main" key={state.step}>
        {page}
      </main>
      <Footer />
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

export default function App() {
  const admin = useAdminRoute();
  if (admin) {
    return (
      <div className="app">
        <Suspense fallback={<p className="container empty-note">Loading the admin…</p>}>
          <Admin />
        </Suspense>
        <Footer />
      </div>
    );
  }
  return (
    <ShopProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </ShopProvider>
  );
}
