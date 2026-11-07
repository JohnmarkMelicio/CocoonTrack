import React from 'react';
import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';

export default function Index() {
  const { user } = useAuth();
  return <Redirect href={user ? '/(tabs)/dashboard' : '/(auth)/login'} />;
}
