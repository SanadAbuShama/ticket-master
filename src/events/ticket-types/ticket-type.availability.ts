export interface TicketTypeCounts {
  ticketTypeId: string;
  capacity: number;
  sold: number;
  held: number;
}

export interface TicketTypeAvailability extends TicketTypeCounts {
  available: number;
}

export function availableOf({ capacity, sold, held }: TicketTypeCounts): number {
  return capacity - sold - held;
}
