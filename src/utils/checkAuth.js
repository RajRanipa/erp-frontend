// src/app/utils/checkAuth.js
'use client';
import { Toast } from "@/Components/toast";
import { axiosInstance } from "@/lib/axiosInstance";
import { useRouter } from 'next/navigation';

/**
 * useCheckAuth
 * Hook that returns an async function `checkAuth` which:
 * - calls /check-auth
 * - updates the user context via the setter you pass in
 * - redirects based on isSetupCompleted
 *
 * Usage:
 *   const { checkAuth } = useCheckAuth();
 *   useEffect(() => { checkAuth(setUserContext); }, []);
 */
export function useCheckAuth() {
  const router = useRouter();
  
  const checkAuth = async (setUserContext) => {
    try {
      const res = await axiosInstance.get('/auth/checkAuth');
      // console.log('getUser /check-auth response:', res.data);
      if (res.data?.status) {
        // Update global context with user info
        setUserContext({
          userId: res.data.user.userId,
          companyId: res.data.user.companyId,
          role: res.data.user.role,
          roleId: res.data.user.roleId || null,
          roleName: res.data.user.roleName || res.data.user.role,
          roleRank: res.data.user.roleRank || 0,
          isOwner: !!res.data.user.isOwner,
          companyName: res.data.user.companyName || '',
          userName: res.data.user.userName || '',
          permissions: res.data.user.permissions || [],
          enabledModules: res.data.user.enabledModules || [],
        });

        // Redirect based on setup
        if (!res.data.user.isSetupCompleted) {
          router.push('/setup');
        } else {
          const params = new URLSearchParams(window.location.search);
          const next = params.get('next');
          const permissions = res.data.user.permissions || [];
          const salesOnlyLanding = !res.data.user.isOwner &&
            !permissions.includes('dashboard:read') && !permissions.includes('dashboard:full') &&
            ['salesorders:submit', 'salesorders:manage', 'salesorders:full'].some(permission => permissions.includes(permission));
          if (next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && new URL(next, window.location.origin).origin === window.location.origin) {
            router.push(next);
          } else {
            router.push(salesOnlyLanding ? '/sales-orders' : '/dashboard');
          }
        }
      }
    } catch (err) {
      Toast.error(err?.response?.data?.message || 'Failed to check authentication. Please try again.');
      console.error('getUser error:', err);
    }
  };

  return { checkAuth };
}
