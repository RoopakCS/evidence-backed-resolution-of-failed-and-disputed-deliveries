import { LoaderCircle } from 'lucide-react';
import { Card, CardContent, CardHeader } from './ui/card';
import { Skeleton } from './ui/skeleton';

export function WorkspaceLoading() {
  return <main className="grid min-h-svh place-items-center bg-page-background p-docket-lg" role="status" aria-label="Restoring your session">
    <LoaderCircle className="size-8 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
  </main>;
}

export function ConversationLoading() {
  return <div className="mx-auto flex h-full min-h-64 w-full max-w-[900px] flex-col justify-center gap-docket-lg p-docket-md sm:p-docket-lg" role="status" aria-label="Loading your conversation" aria-busy="true">
    <div aria-hidden="true" className="flex flex-col gap-docket-sm">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-3 w-1/2" />
    </div>
    <Skeleton className="ml-auto h-12 w-1/2 rounded-xl" />
    <div aria-hidden="true" className="flex flex-col gap-docket-sm">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="h-3 w-3/4" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-3 w-1/3" />
    </div>
  </div>;
}

export function ShipmentDetailsLoading() {
  return <div className="flex flex-col gap-docket-md md:gap-5" role="status" aria-label="Loading shipment details" aria-busy="true">
    <Skeleton className="h-8 w-2/3 max-w-sm" />
    <Skeleton className="h-4 w-1/2 max-w-md" />
    <Card><CardContent className="grid gap-docket-md p-docket-md md:grid-cols-3">
      {[0, 1, 2].map(item => <div key={item} className="flex items-center gap-3" aria-hidden="true">
        <Skeleton className="size-9 shrink-0" />
        <div className="flex flex-1 flex-col gap-docket-sm"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-4 w-3/4" /></div>
      </div>)}
    </CardContent></Card>
    {[0, 1, 2].map(item => <Card key={item}>
      <CardHeader spacing="none" className="border-b border-border px-docket-md py-docket-md"><Skeleton className="h-5 w-40" /></CardHeader>
      <CardContent className="flex flex-col gap-3 p-docket-md"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" />{item === 0 && <Skeleton className="h-4 w-3/4" />}</CardContent>
    </Card>)}
  </div>;
}
