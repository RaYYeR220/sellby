import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AppIdentity } from '@wallet-ui/react-native-kit'
import { MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { ShareIntentProvider } from 'expo-share-intent'
import type { ReactNode } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'

export const SELLBY_IDENTITY: AppIdentity = {
  name: 'Sellby',
  uri: 'https://getsellby.vercel.app',
  icon: 'favicon.png',
}

/** Sellby always works on mainnet: the tokens it checks and the swaps it builds only exist there. */
export const MAINNET = { id: 'solana:mainnet' as const, url: 'https://api.mainnet-beta.solana.com' }

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 20_000 } },
})

export function SellbyProviders({ children }: { children: ReactNode }) {
  return (
    <ShareIntentProvider options={{ resetOnBackground: true }}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <MobileWalletProvider cluster={MAINNET} identity={SELLBY_IDENTITY}>
              {children}
            </MobileWalletProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ShareIntentProvider>
  )
}
