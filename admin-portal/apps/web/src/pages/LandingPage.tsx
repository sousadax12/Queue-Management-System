import {
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Container,
  Group,
  List,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { useEffect, useState } from 'react';
import { COPY, type Lang } from '../landing/copy';
import { FALLBACK_APPS, type AppFile, fetchLatestApps, megabytes } from '../landing/release';

const TILES = [
  { number: 'A 014', place: '3', live: true },
  { number: 'A 013', place: '1', live: false },
  { number: 'B 007', place: '2', live: false },
];

/** The public page at `/` for visitors who are not signed in. */
export function LandingPage({
  onSignIn,
  fetcher,
}: {
  /** Opens /sign-in, where Google creates the account on a first sign-in. */
  onSignIn: () => void;
  fetcher?: typeof fetch;
}) {
  const [lang, setLang] = useState<Lang>('pt');
  const [apps, setApps] = useState(FALLBACK_APPS);
  const copy = COPY[lang];

  useEffect(() => {
    const abort = new AbortController();
    void fetchLatestApps(fetcher, abort.signal).then((latest) => {
      if (!abort.signal.aborted) setApps(latest);
    });
    return () => {
      abort.abort();
    };
  }, [fetcher]);

  const signIn = (label: string, variant: 'filled' | 'default') => (
    <Button
      component="a"
      href="/sign-in"
      variant={variant}
      onClick={(event: React.MouseEvent) => {
        event.preventDefault();
        onSignIn();
      }}
    >
      {label}
    </Button>
  );

  const download = (path: string, name: string, text: string, file: AppFile) => (
    <Card withBorder padding="lg">
      <Stack gap="xs" h="100%" justify="space-between">
        <div>
          <Title order={3} size="h4">
            {name}
          </Title>
          <Text size="sm" c="dimmed" mt={4}>
            {text}
          </Text>
          <Text size="sm" mt="sm">
            {`v${file.version} · ${megabytes(file.bytes)} · ${copy.android}`}
          </Text>
        </div>
        <Button component="a" href={path}>
          {copy.download}
        </Button>
      </Stack>
    </Card>
  );

  return (
    <Box lang={lang} bg="var(--mantine-color-gray-0)" mih="100vh">
      <Paper component="header" withBorder radius={0} py="sm">
        <Container size="lg">
          <Group justify="space-between" wrap="nowrap">
            <Text fw={700}>Queue Management</Text>
            <Group gap="xs" wrap="nowrap">
              <Button
                variant="subtle"
                size="xs"
                onClick={() => {
                  setLang(lang === 'pt' ? 'en' : 'pt');
                }}
              >
                {copy.switchTo}
              </Button>
              {signIn(copy.signIn, 'default')}
            </Group>
          </Group>
        </Container>
      </Paper>

      <Container size="lg" py={{ base: 'xl', sm: 56 }}>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" verticalSpacing="xl">
          <Stack gap="md" justify="center">
            <Badge variant="light" w="fit-content">
              {copy.tagline}
            </Badge>
            <Title order={1} size="h1">
              {copy.title}
            </Title>
            <Text c="dimmed" size="lg">
              {copy.lead}
            </Text>
            <Group>
              {signIn(copy.signUp, 'filled')}
              <Button component="a" href="/tv" variant="default">
                {`${copy.download}: ${copy.displayApp.name}`}
              </Button>
            </Group>
          </Stack>
          <Paper radius="lg" p="md" bg="dark.8" aria-hidden style={{ alignSelf: 'center' }}>
            <Stack gap="sm">
              {TILES.map((tile) => (
                <Group
                  key={tile.number}
                  justify="space-between"
                  p="md"
                  bg={tile.live ? 'indigo.6' : 'dark.6'}
                  style={{ borderRadius: 'var(--mantine-radius-md)' }}
                >
                  <Text c="white" fw={800} fz={32} lh={1}>
                    {tile.number}
                  </Text>
                  <Text c="white" fz="lg">
                    {tile.live ? `${copy.tvBadge} · ` : ''}
                    {tile.place}
                  </Text>
                </Group>
              ))}
            </Stack>
          </Paper>
        </SimpleGrid>

        <Title order={2} mt={64} mb="lg">
          {copy.howTitle}
        </Title>
        <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }}>
          {copy.steps.map((step, index) => (
            <Card key={step.title} withBorder padding="lg">
              <ThemeIcon radius="xl" size="lg" mb="sm">
                {index + 1}
              </ThemeIcon>
              <Title order={3} size="h4">
                {step.title}
              </Title>
              <Text size="sm" c="dimmed" mt={4}>
                {step.text}
              </Text>
            </Card>
          ))}
        </SimpleGrid>

        <Title order={2} mt={64} mb="lg">
          {copy.featuresTitle}
        </Title>
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
          {copy.features.map((feature) => (
            <Paper key={feature.title} p="md" withBorder>
              <Text fw={600}>{feature.title}</Text>
              <Text size="sm" c="dimmed">
                {feature.text}
              </Text>
            </Paper>
          ))}
        </SimpleGrid>

        <Title order={2} mt={64}>
          {copy.installTitle}
        </Title>
        <Text c="dimmed" mb="lg">
          {copy.installLead}
        </Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {download('/tv', copy.displayApp.name, copy.displayApp.text, apps.display)}
          {download('/operator', copy.operatorApp.name, copy.operatorApp.text, apps.operator)}
        </SimpleGrid>

        <Title order={3} mt="xl" mb="sm">
          {copy.downloaderTitle}
        </Title>
        <List type="ordered" spacing="xs">
          {copy.downloaderSteps.map((step) => (
            <List.Item key={step}>{step}</List.Item>
          ))}
        </List>
        <Paper withBorder p="md" mt="md">
          <Text fw={600}>{copy.optionalTitle}</Text>
          <Text size="sm" c="dimmed">
            {copy.optionalText}
          </Text>
        </Paper>
      </Container>

      <Paper component="footer" withBorder radius={0} py="lg">
        <Container size="lg">
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {copy.footer}
            </Text>
            <Anchor
              href="/sign-in"
              size="sm"
              onClick={(event) => {
                event.preventDefault();
                onSignIn();
              }}
            >
              {copy.signIn}
            </Anchor>
          </Group>
        </Container>
      </Paper>
    </Box>
  );
}
