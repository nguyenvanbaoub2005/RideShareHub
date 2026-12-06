import { Stack } from 'expo-router';

export default function PassengerLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="results" />
      <Stack.Screen name="trip/[tripId]" />
      <Stack.Screen name="bookings" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="tracking/[tripId]" />
      <Stack.Screen name="account" />
    </Stack>
  );
}
