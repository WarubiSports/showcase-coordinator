'use client'

import Link from 'next/link'
import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { getBest } from '@/lib/selection-tests'
import type { Player, PaymentStatus } from '@/types'

interface PlayerListProps {
  players: Player[]
  isLoading: boolean
  onEdit: (player: Player) => void
  onDelete: (id: string) => void
  onTogglePayment: (id: string, currentStatus: PaymentStatus) => void
}

const PAYMENT_BADGE_STYLES: Record<PaymentStatus, string> = {
  paid: 'bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30',
  pending: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/30',
  refunded: 'bg-gray-500/15 text-gray-600 dark:text-gray-400 border-gray-500/30',
}

function formatDate(dateString: string | null): string | null {
  if (!dateString) return null
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function PlayerCard({
  player,
  onEdit,
  onDelete,
  onTogglePayment,
}: {
  player: Player
  onEdit: () => void
  onDelete: () => void
  onTogglePayment: () => void
}) {
  const bestBroadJump = getBest(player.broad_jump_1, player.broad_jump_2)
  const bestSprint = getBest(player.sprint_1, player.sprint_2, true)
  const bestHighJump = getBest(player.high_jump_1, player.high_jump_2)

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold">{player.name}</h3>
              {player.position && (
                <Badge variant="outline">{player.position}</Badge>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {player.birth_year && <span>{player.birth_year}</span>}
              {player.club && <span>{player.club}</span>}
              {player.country && <span>{player.country}</span>}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button
                onClick={onTogglePayment}
                className="focus:outline-none"
                title={player.payment_status === 'refunded' ? 'Refunded' : `Click to mark as ${player.payment_status === 'pending' ? 'paid' : 'pending'}`}
              >
                <Badge className={`cursor-pointer ${PAYMENT_BADGE_STYLES[player.payment_status]}`}>
                  {player.payment_status}
                </Badge>
              </button>
              {player.registered_at && (
                <span className="text-xs text-muted-foreground">
                  Reg. {formatDate(player.registered_at)}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={onEdit}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onDelete}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        </div>

        {/* Test scores summary */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded bg-muted/50 p-2">
            <div className="text-xs text-muted-foreground">Broad Jump</div>
            <div className="font-semibold">
              {bestBroadJump !== null ? `${bestBroadJump} cm` : '—'}
            </div>
          </div>
          <div className="rounded bg-muted/50 p-2">
            <div className="text-xs text-muted-foreground">Sprint</div>
            <div className="font-semibold">
              {bestSprint !== null ? `${bestSprint} s` : '—'}
            </div>
          </div>
          <div className="rounded bg-muted/50 p-2">
            <div className="text-xs text-muted-foreground">High Jump</div>
            <div className="font-semibold">
              {bestHighJump !== null ? `${bestHighJump} cm` : '—'}
            </div>
          </div>
        </div>

        <Link href="/invites/tests" className="mt-2 block text-center text-xs text-muted-foreground underline">
          Enter results under Tests
        </Link>
      </CardContent>
    </Card>
  )
}

export function PlayerList({ players, isLoading, onEdit, onDelete, onTogglePayment }: PlayerListProps) {
  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[...Array(6)].map((_, i) => (
          <Skeleton key={i} className="h-40" />
        ))}
      </div>
    )
  }

  if (players.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="text-muted-foreground">No players yet. Add your first player to get started.</p>
      </div>
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {players.map((player) => (
        <PlayerCard
          key={player.id}
          player={player}
          onEdit={() => onEdit(player)}
          onDelete={() => onDelete(player.id)}
          onTogglePayment={() => onTogglePayment(player.id, player.payment_status)}
        />
      ))}
    </div>
  )
}
