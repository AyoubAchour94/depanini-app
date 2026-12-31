import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';

const SIGN_IN = ['sign-in'];

/**
 * One way to sign in or sign up. Only one can run at a time, on any screen:
 * `busy` is true while any of them runs, and `start` does nothing then. On
 * success the auth listener flips the session and the router leaves the screen.
 */
export function useSignIn<Method = void>(signIn: (method: Method) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const busy = useIsMutating({ mutationKey: SIGN_IN }) > 0;
  const mutation = useMutation({
    mutationKey: SIGN_IN,
    mutationFn: signIn,
    // Offline, fail with a message instead of waiting for the network (and blocking the others).
    networkMode: 'always',
  });

  return {
    /** Checks the cache, not `busy`: a second tap can come before the next render. */
    start: (method: Method) => {
      if (queryClient.isMutating({ mutationKey: SIGN_IN }) === 0) mutation.mutate(method);
    },
    busy,
    /** The method that runs now, or ran last. */
    method: mutation.variables,
    /** When it started, 0 before the first: tells one refusal from the next with the same message. */
    submittedAt: mutation.submittedAt,
    isPending: mutation.isPending,
    error: mutation.error,
  };
}
