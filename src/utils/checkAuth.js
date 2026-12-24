// src/app/utils/checkAuth.js
'use client';
import { Toast } from "@/Components/toast";
import { useUser } from '@/context/UserContext';
import { axiosInstance } from "@/lib/axiosInstance";
import { useRouter } from 'next/navigation';

export async function loadSessionUser(signal) {
  const { data } = await axiosInstance.get('/auth/checkAuth', { signal });
  const user = data?.user;
  if (!data?.status || !user?.userId) throw new Error('Unable to load your account.');
  return {
    userId: user.userId,
    companyId: user.companyId,
    role: user.role,
    roleId: user.roleId || null,
    roleName: user.roleName || user.role,
    roleRank: user.roleRank || 0,
    isOwner: !!user.isOwner,
    companyName: user.companyName || '',
    userName: user.userName || '',
    permissions: user.permissions || [],
    enabledModules: user.enabledModules || [],
    isSetupCompleted: !!user.isSetupCompleted,
  };
}

export function useCheckAuth() {
  const router = useRouter();
  const { setSessionUser } = useUser();

  const checkAuth = async () => {
    try {
      const user = await loadSessionUser();
      setSessionUser(user);
      if (!user.isSetupCompleted) {
        router.push('/setup');
        return;
      }
      const next = new URLSearchParams(window.location.search).get('next');
      const { permissions } = user;
      const salesOnlyLanding = !user.isOwner &&
        !permissions.includes('dashboard:read') && !permissions.includes('dashboard:full') &&
        ['salesorders:submit', 'salesorders:manage', 'salesorders:full'].some(permission => permissions.includes(permission));
      if (next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && new URL(next, window.location.origin).origin === window.location.origin) {
        router.push(next);
      } else {
        router.push(salesOnlyLanding ? '/sales-orders' : '/dashboard');
      }
    } catch (err) {
      Toast.error(err?.response?.data?.message || 'Failed to check authentication. Please try again.');
      console.error('getUser error:', err);
    }
  };

  return { checkAuth };
}
