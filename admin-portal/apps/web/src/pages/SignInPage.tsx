import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Anchor, Button, Divider, PasswordInput, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAuth } from '../auth/context';
import { authErrorMessage } from '../auth/errors';
import { AuthCard } from './AuthCard';

const formSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});
type FormValues = z.infer<typeof formSchema>;

export function SignInPage() {
  const auth = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '' },
  });

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(authErrorMessage(err));
    }
  };

  const onSubmit = form.handleSubmit((v) =>
    run(() => auth.signInWithPassword(v.email, v.password)),
  );

  const onGoogle = async () => {
    setGoogleBusy(true);
    await run(() => auth.signInWithGoogle());
    setGoogleBusy(false);
  };

  const onReset = async () => {
    const email = form.getValues('email');
    if (!(await form.trigger('email'))) return;
    await run(async () => {
      await auth.sendPasswordReset(email);
      setNotice(`If ${email} has an account, a reset link is on its way.`);
    });
  };

  const { errors, isSubmitting } = form.formState;
  return (
    <AuthCard
      title="Sign in"
      subtitle="Sign in with Google to add your TVs. New here? Google sets up your account."
    >
      {(error ?? auth.redirectError) && (
        <Alert color="red" variant="light">
          {error ?? auth.redirectError}
        </Alert>
      )}
      {notice && (
        <Alert color="blue" variant="light">
          {notice}
        </Alert>
      )}
      <Button size="md" onClick={() => void onGoogle()} loading={googleBusy}>
        Continue with Google
      </Button>
      <Divider label="Existing staff and operator accounts" labelPosition="center" />
      <form onSubmit={(e) => void onSubmit(e)} noValidate>
        <Stack gap="sm">
          <TextInput
            label="Email"
            type="email"
            autoComplete="email"
            {...form.register('email')}
            error={errors.email?.message}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            {...form.register('password')}
            error={errors.password?.message}
          />
          <Button type="submit" variant="default" loading={isSubmitting}>
            Sign in with email
          </Button>
        </Stack>
      </form>
      <Anchor component="button" type="button" size="sm" onClick={() => void onReset()}>
        Forgot password?
      </Anchor>
    </AuthCard>
  );
}
