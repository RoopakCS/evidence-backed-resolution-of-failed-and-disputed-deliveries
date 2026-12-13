import type * as React from 'react';
import * as Flags from 'country-flag-icons/react/3x2';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PHONE_CODES } from '../../../pwa/form-options';

type FlagComponent = (props: React.SVGProps<SVGSVGElement>) => React.JSX.Element;
const FLAG_MAP = Flags as unknown as Record<string, FlagComponent | undefined>;

interface PhoneCodeSelectProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  'aria-label'?: string;
  className?: string;
  compact?: boolean;
}

export function PhoneCodeSelect({
  id,
  value,
  onValueChange,
  disabled,
  'aria-label': ariaLabel = 'Country code',
  className,
  compact = false,
}: PhoneCodeSelectProps) {
  const selected = PHONE_CODES.find((item) => item.code === value);
  const SelectedFlag = selected ? FLAG_MAP[selected.iso] : undefined;

  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={className}>
        <SelectValue>
          <span className="inline-flex items-center gap-2">
            {SelectedFlag && (
              <SelectedFlag className="h-3.5 w-5 shrink-0 rounded-[2px]" aria-hidden="true" />
            )}
            <span>{compact ? value : (selected?.label ?? value)}</span>
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectGroup>
          {PHONE_CODES.map((country) => {
            const Flag = FLAG_MAP[country.iso];
            return (
              <SelectItem key={country.code} value={country.code}>
                <span className="inline-flex items-center gap-2">
                  {Flag && <Flag className="h-3.5 w-5 shrink-0 rounded-[2px]" aria-hidden="true" />}
                  <span>{country.label}</span>
                </span>
              </SelectItem>
            );
          })}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
