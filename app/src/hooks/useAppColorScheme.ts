/**
 * Custom color scheme hook that always returns 'light'
 * This ensures the app stays in light mode regardless of system settings
 * 
 * Quick fix: All screens/components that use useColorScheme() from react-native
 * will still respond to system dark mode. For a complete fix, replace all
 * useColorScheme() calls with useAppColorScheme() or just set isDark = false.
 */
export function useAppColorScheme(): 'light' {
  return 'light';
}

export default useAppColorScheme;
