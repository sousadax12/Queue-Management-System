import { Select } from '@mantine/core';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { scopeOf } from '../auth/guard';
import {
  type Establishment,
  type EstablishmentList,
  useEstablishments,
} from '../data/establishment';

const appRoute = getRouteApi('/app');

export function EstablishmentSelect({
  sites,
  value,
  onChange,
  label = 'Establishment',
}: {
  sites: Establishment[];
  value: string | null;
  onChange: (siteId: string) => void;
  label?: string;
}) {
  return (
    <Select
      label={label}
      data={sites.map((s) => ({ value: s.id, label: s.name }))}
      value={value}
      allowDeselect={false}
      onChange={(v) => {
        if (v !== null) onChange(v);
      }}
    />
  );
}

/** The establishment's name for the notice after pairing; null with one, where it adds nothing. */
export function establishmentName(list: EstablishmentList, siteId: string): string | null {
  if (list.status !== 'ready' || list.sites.length < 2) return null;
  return list.sites.find((s) => s.id === siteId)?.name ?? null;
}

/**
 * The establishments the signed-in person works in and the one picked for what they add next.
 * `picker` is null while there is nothing to choose between; `siteId` is then undefined, and the
 * server puts the TV in the account's first establishment (or the manager's only one).
 */
export function useEstablishmentPick(): {
  list: EstablishmentList;
  siteId: string | undefined;
  picker: ReactNode;
} {
  const { claims } = appRoute.useRouteContext();
  const list = useEstablishments(claims.org ?? '', scopeOf(claims));
  const [chosen, setChosen] = useState<string | null>(null);
  if (list.status !== 'ready' || list.sites.length < 2) {
    return { list, siteId: undefined, picker: null };
  }
  const siteId = list.sites.some((s) => s.id === chosen) ? chosen : (list.sites[0]?.id ?? null);
  return {
    list,
    siteId: siteId ?? undefined,
    picker: <EstablishmentSelect sites={list.sites} value={siteId} onChange={setChosen} />,
  };
}
