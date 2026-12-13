import * as React from 'react';
import { Check } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  getCitySuggestions,
  getCountrySuggestions,
  getStateSuggestions,
} from '../../../pwa/geo-suggestions';

export type LocationKind = 'country' | 'state' | 'city';

export interface LocationInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange'> {
  kind: LocationKind;
  country?: string;
  state?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

export function LocationInput({
  kind,
  country,
  state,
  value,
  defaultValue,
  onValueChange,
  onFocus,
  onBlur,
  onKeyDown,
  disabled,
  id,
  className,
  autoComplete,
  ...props
}: LocationInputProps) {
  const generatedId = React.useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-suggestions`;

  const [internalValue, setInternalValue] = React.useState(defaultValue ?? '');
  const currentValue = value !== undefined ? value : internalValue;

  React.useEffect(() => {
    if (value === undefined) {
      setInternalValue(defaultValue ?? '');
    }
  }, [defaultValue, value]);

  const [open, setOpen] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<string[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const anchorRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open || disabled) {
      return;
    }

    let cancelled = false;
    if (kind === 'country') {
      setSuggestions(getCountrySuggestions(currentValue));
      setActiveIndex(-1);
      return;
    }
    if (kind === 'state') {
      setSuggestions(getStateSuggestions(currentValue, country));
      setActiveIndex(-1);
      return;
    }

    void getCitySuggestions(currentValue, country, state).then((items) => {
      if (!cancelled) {
        setSuggestions(items);
        setActiveIndex(-1);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, disabled, kind, currentValue, country, state]);

  const updateValue = (next: string) => {
    if (value === undefined) {
      setInternalValue(next);
    }
    onValueChange?.(next);
  };

  const selectSuggestion = (option: string) => {
    updateValue(option);
    setOpen(false);
    setActiveIndex(-1);
  };

  const showMenu = open && !disabled && suggestions.length > 0;
  const normalizedCurrent = currentValue.trim().toLowerCase();

  return (
    <Popover open={showMenu} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={anchorRef} className="relative w-full">
          <Input
            id={inputId}
            value={currentValue}
            disabled={disabled}
            autoComplete={autoComplete ?? 'off'}
            role="combobox"
            aria-expanded={showMenu}
            aria-autocomplete="list"
            aria-controls={showMenu ? listboxId : undefined}
            aria-activedescendant={
              showMenu && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
            }
            className={className}
            onChange={(event) => {
              updateValue(event.target.value);
              if (!open) setOpen(true);
            }}
            onFocus={(event) => {
              setOpen(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              onBlur?.(event);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                if (!open) {
                  setOpen(true);
                } else if (suggestions.length > 0) {
                  setActiveIndex((prev) => (prev + 1) % suggestions.length);
                }
              } else if (event.key === 'ArrowUp' && showMenu) {
                event.preventDefault();
                setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
              } else if (event.key === 'Enter' && showMenu && activeIndex >= 0) {
                event.preventDefault();
                selectSuggestion(suggestions[activeIndex]);
              } else if (event.key === 'Escape' && open) {
                event.preventDefault();
                setOpen(false);
              } else if (event.key === 'Tab' && open) {
                setOpen(false);
              }
              onKeyDown?.(event);
            }}
            {...props}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (anchorRef.current?.contains(event.target as Node)) {
            event.preventDefault();
          }
        }}
        className="w-(--radix-popover-trigger-width) min-w-48 p-1"
      >
        <div
          id={listboxId}
          role="listbox"
          className="flex max-h-60 flex-col overflow-y-auto"
        >
          {suggestions.map((option, index) => {
            const isSelected = option.toLowerCase() === normalizedCurrent;
            const isActive = index === activeIndex;
            return (
              <button
                key={option}
                id={`${listboxId}-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectSuggestion(option)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                  isActive || isSelected
                    ? 'bg-accent text-accent-foreground'
                    : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <span className="truncate">{option}</span>
                {isSelected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
