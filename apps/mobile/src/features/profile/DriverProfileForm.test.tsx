import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react-native';

import { createTestQueryClient } from '@/test/queryClient';
import { renderWithI18n } from '@/test/render';

import { DriverProfileForm } from './DriverProfileForm';

jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'signed-in', user: { uid: 'u1' } }),
}));
jest.mock('@/firebase/firebase', () => ({ getCurrentIdToken: async () => 'id-token' }));

const saved = {
  fullName: 'Sami Trabelsi',
  phone: '+21622333444',
  truckType: 'wheel_lift',
  plateNumber: '123 TU 4567',
} as const;

const renderForm = (props: Partial<React.ComponentProps<typeof DriverProfileForm>>) =>
  renderWithI18n(
    <QueryClientProvider client={createTestQueryClient()}>
      <DriverProfileForm mode="onboarding" layout={{ title: 'Your details' }} {...props} />
    </QueryClientProvider>,
  );

const name = () => screen.getByLabelText('Full name');

describe('DriverProfileForm name', () => {
  it('starts with the name Apple or Google gave, which can be changed', async () => {
    await renderForm({ suggestedName: 'Karim Ben Ali' });
    expect(name()).toHaveDisplayValue('Karim Ben Ali');
    await fireEvent.changeText(name(), 'Karim B');
    expect(name()).toHaveDisplayValue('Karim B');
  });

  it('starts empty when there is no name', async () => {
    await renderForm({});
    expect(name()).toHaveDisplayValue('');
  });

  it('keeps the saved name over the suggested one', async () => {
    await renderForm({ mode: 'edit', initial: saved, suggestedName: 'Karim Ben Ali' });
    expect(name()).toHaveDisplayValue('Sami Trabelsi');
  });
});
