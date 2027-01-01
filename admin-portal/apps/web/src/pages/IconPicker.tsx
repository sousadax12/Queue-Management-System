import {
  Alert,
  Chip,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useEffect, useMemo, useState } from 'react';
import {
  type IconEntry,
  type IconList,
  loadIcons,
  searchIcons,
  suggestedIcons,
} from '../data/icons';
import { Glyph } from './Glyph';

function IconGrid({
  icons,
  selected,
  onPick,
}: {
  icons: IconEntry[];
  selected: number;
  onPick: (icon: IconEntry) => void;
}) {
  return (
    <SimpleGrid cols={{ base: 6, sm: 8 }} spacing={4}>
      {icons.map((i) => (
        <UnstyledButton
          key={i.codePoint}
          aria-label={i.label}
          title={i.label}
          aria-pressed={selected === i.codePoint}
          onClick={() => {
            onPick(i);
          }}
          style={{
            height: 44,
            display: 'grid',
            placeItems: 'center',
            fontSize: 20,
            borderRadius: 6,
            border: `2px solid ${selected === i.codePoint ? '#2D5B9F' : 'transparent'}`,
          }}
        >
          <Glyph codePoint={i.codePoint} />
        </UnstyledButton>
      ))}
    </SimpleGrid>
  );
}

/** Every Font Awesome Free Solid icon, with Suggested first, category chips and a search. */
export function IconPicker({
  selected,
  onPick,
  onClose,
}: {
  selected: number;
  onPick: (icon: IconEntry) => void;
  onClose: () => void;
}) {
  const phone = useMediaQuery('(max-width: 48em)');
  const [list, setList] = useState<IconList | 'error' | null>(null);
  const [text, setText] = useState('');
  const [category, setCategory] = useState('all');

  useEffect(() => {
    let live = true;
    loadIcons().then(
      (l) => {
        if (live) setList(l);
      },
      () => {
        if (live) setList('error');
      },
    );
    return () => {
      live = false;
    };
  }, []);

  const loaded = typeof list === 'object' && list !== null ? list : null;
  const searching = text.trim() !== '';
  const shown = useMemo(() => {
    if (!loaded) return [];
    const inCategory =
      category === 'all'
        ? loaded.icons
        : loaded.icons.filter((i) => i.categories.includes(category));
    return searchIcons(inCategory, text);
  }, [loaded, category, text]);
  const suggested = useMemo(() => (loaded ? suggestedIcons(loaded.icons) : []), [loaded]);

  return (
    <Modal opened onClose={onClose} fullScreen={phone} size="lg" title="Choose an icon">
      <Stack>
        <TextInput
          type="search"
          label="Search"
          placeholder="Try tooth, money or parcel"
          data-autofocus
          value={text}
          onChange={(e) => {
            setText(e.currentTarget.value);
          }}
        />
        {loaded && (
          <Chip.Group multiple={false} value={category} onChange={setCategory}>
            <Group gap={6} wrap="nowrap" style={{ overflowX: 'auto', paddingBottom: 4 }}>
              <Chip value="all" size="xs">
                All
              </Chip>
              {loaded.categories.map((c) => (
                <Chip key={c.id} value={c.id} size="xs" style={{ flex: 'none' }}>
                  {c.label}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
        )}
        {list === null && <Loader size="sm" aria-label="Loading icons" />}
        {list === 'error' && (
          <Alert color="red" variant="light">
            Could not load the icons. Check your connection and try again.
          </Alert>
        )}
        {loaded && !searching && category === 'all' && (
          <div>
            <Text size="sm" fw={500} mb={4}>
              Suggested
            </Text>
            <IconGrid icons={suggested} selected={selected} onPick={onPick} />
          </div>
        )}
        {loaded && shown.length === 0 && <Text c="dimmed">No icon matches “{text.trim()}”.</Text>}
        {loaded && shown.length > 0 && (
          <div>
            {!searching && category === 'all' && (
              <Text size="sm" fw={500} mb={4}>
                All icons
              </Text>
            )}
            <IconGrid icons={shown} selected={selected} onPick={onPick} />
          </div>
        )}
      </Stack>
    </Modal>
  );
}
