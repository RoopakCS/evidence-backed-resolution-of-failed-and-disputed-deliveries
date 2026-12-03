import { Link } from 'react-router-dom';
import { Bell, LaptopMinimal, Menu, Search, ShieldCheck, Ticket, Truck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '../components/ui/sheet';
import deliveryIllustration from '../assets/Package Delivery Tracking Journey.png';

const features = [
  { title: 'Track your parcel', description: 'See the latest recorded status and delivery activity.', icon: LaptopMinimal },
  { title: 'Review delivery updates', description: 'Follow the events recorded for your shipment.', icon: Bell },
  { title: 'Resolve an issue', description: 'Raise a delivery concern with the case history in view.', icon: Ticket },
  { title: 'Your deliveries, your account', description: 'Keep your shipment details together in one place.', icon: ShieldCheck },
] as const;

export function LandingPage() {
  return (
    <div className="docket-landing min-h-svh overflow-x-clip bg-background text-foreground">
      <a href="#landing-content" className="sr-only rounded-lg bg-background p-docket-md focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:ring-2 focus:ring-ring">Skip to content</a>
      <header className="border-b border-border/60 bg-background/90">
        <div className="mx-auto flex min-h-20 max-w-[1440px] items-center justify-between gap-docket-md px-docket-md sm:px-docket-xl lg:px-docket-2xl">
          <Link to="/" aria-label="Docket home" className="flex shrink-0 items-center gap-docket-sm rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="grid size-11 place-items-center rounded-xl bg-primary font-display text-xl font-bold text-primary-foreground" aria-hidden="true">D</span>
            <span className="font-display text-2xl font-semibold">Docket</span>
          </Link>

          <div className="hidden items-center gap-docket-md lg:flex">
            <Button asChild variant="ghost"><Link to="/login">Sign in</Link></Button>
            <Button asChild><Link to="/register">Create account</Link></Button>
          </div>
          <Sheet>
            <SheetTrigger asChild><Button variant="outline" size="icon" aria-label="Open navigation" className="lg:hidden"><Menu aria-hidden="true" /></Button></SheetTrigger>
            <SheetContent side="right" className="max-w-[calc(100vw-32px)] gap-0 overflow-y-auto px-docket-lg pt-docket-xl pb-[max(var(--space-lg),env(safe-area-inset-bottom))] data-[side=right]:w-[320px]">
              <SheetHeader className="gap-docket-md p-0">
                <SheetTitle className="flex items-center gap-docket-sm pr-docket-xl">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary font-display text-xl font-bold text-primary-foreground" aria-hidden="true">D</span>
                  <span className="font-display text-2xl font-semibold">Docket</span>
                </SheetTitle>
                <SheetDescription>Sign in to manage your deliveries, or create your customer account.</SheetDescription>
              </SheetHeader>
              <nav aria-label="Mobile account navigation" className="flex flex-col gap-docket-md pt-docket-xl">
                <SheetClose asChild><Button asChild variant="outline" className="w-full"><Link to="/login">Sign in</Link></Button></SheetClose>
                <SheetClose asChild><Button asChild className="w-full"><Link to="/register">Create account</Link></Button></SheetClose>
              </nav>
              <p className="mt-auto flex items-center gap-docket-sm pt-docket-2xl text-xs text-muted-foreground"><Truck className="size-4 shrink-0 text-primary" aria-hidden="true" />Delivery made transparent.</p>
            </SheetContent>
          </Sheet>
        </div>
      </header>
      <main id="landing-content" className="mx-auto max-w-[1440px] px-docket-md sm:px-docket-xl lg:px-docket-2xl">
        <section id="customers" aria-labelledby="landing-heading" className="grid scroll-mt-8 items-center gap-docket-xl py-docket-2xl md:grid-cols-2 lg:min-h-[580px] lg:gap-docket-2xl lg:py-20 xl:min-h-[640px]">
          <div className="flex min-w-0 flex-col items-start gap-docket-lg lg:gap-docket-xl">
            <p className="flex items-center gap-docket-sm text-sm text-muted-foreground"><Truck className="size-4" aria-hidden="true" />A clearer record of every delivery</p>
            <h1 id="landing-heading" className="max-w-xl font-display text-4xl leading-tight font-medium tracking-tight sm:text-5xl xl:text-6xl">Your parcel.<br />The whole story.</h1>
            <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">Track your delivery, leave instructions in your own words, and review the proof when something goes wrong.</p>
            <div className="flex w-full flex-wrap gap-docket-sm lg:w-auto">
              <Button asChild><Link to="/track"><Search data-icon="inline-start" aria-hidden="true" />Track a shipment</Link></Button>
              <Button asChild variant="outline"><Link to="/register">Create account</Link></Button>
            </div>
          </div>
          <picture className="mx-auto block w-full min-w-0 max-w-[720px]">
            <img src={deliveryIllustration} alt="A parcel following a purple delivery route to a location pin." width={1536} height={1024} fetchPriority="high" decoding="async" className="h-auto w-full object-contain" />
          </picture>
        </section>
        <section id="features" aria-labelledby="features-heading" className="scroll-mt-8 border-t border-border py-docket-xl lg:py-docket-2xl">
          <h2 id="features-heading" className="sr-only">Delivery tools for Docket customers</h2>
          <ul className="grid gap-docket-xl sm:grid-cols-2 lg:grid-cols-4 lg:gap-docket-lg">
            {features.map(({ title, description, icon: Icon }) => (
              <li key={title} className="flex min-w-0 items-start gap-docket-md">
                <Icon className="mt-docket-xs size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="flex min-w-0 flex-col gap-docket-sm">
                  <h3 className="text-base font-medium">{title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
