import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const titles: Record<string, string> = {
  '/': 'T-Shirts, Artwear & Apparel', '/shop': 'Shop T-shirts', '/collections': 'Collections',
  '/custom': 'Custom T-shirt studio', '/about': 'About the studio', '/returns': 'Returns & exchanges',
  '/cart': 'Shopping bag', '/checkout': 'Secure checkout', '/search': 'Search the collection',
  '/login': 'Sign in', '/register': 'Create account',
};
export function RouteMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    const privatePage = /^\/(?:admin|account|cart|checkout|login|register|forgot-password|reset-password)(?:\/|$)/.test(pathname);
    document.title = 'ELASHA — ' + (titles[pathname] ?? (pathname.startsWith('/admin') ? 'Store control room' : pathname.startsWith('/account') ? 'Your account' : 'Artwear & Apparel'));
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = privatePage ? 'noindex, nofollow' : 'index, follow';
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
