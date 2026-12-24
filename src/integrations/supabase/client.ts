import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://xihkbsbksnzavaxvolox.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_g-WMwUyafUAt0tQ1nlVWAw_bRBfD-yP";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
