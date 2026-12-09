import { Text } from 'react-native'

import type { SessionResponse } from '@/api/contract'
import { ConnectButtons } from '@/features/sellby/connect-buttons'

import { Card } from './kit'
import { type } from './theme'

/** The one signed-out state: why signing in helps here, then the wallet buttons. Same on Holdings, Ledger and You. */
export function SignInCard({ text, onSignedIn }: { text: string; onSignedIn?: (s: SessionResponse) => void }) {
  return (
    <Card style={{ gap: 14 }}>
      <Text style={type.body}>{text}</Text>
      <ConnectButtons onSignedIn={onSignedIn} />
    </Card>
  )
}
