-- The signed-in application calls display_management_state_r2(), not its legacy
-- projection helper. R2 and its helper are owned by postgres, so the nested call
-- still uses R2's definer context and the helper's existing actor/screen checks.
revoke execute on function public.display_management_state()
  from authenticated;
