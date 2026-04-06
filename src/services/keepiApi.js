// src/services/keepiApi.js
import { supabase } from "../lib/supabase";

async function fetchContracts(userId) {
  const { data, error } = await supabase
    .from("contracts")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(c => ({ ...c, id: c.id }));
}

async function fetchContractsForUser(userId) {
  const { data, error } = await supabase
    .from("contracts")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

async function insertContract(userId, contract) {
  const { capex, opex, term, name, date, commission } = contract;
  const { data, error } = await supabase
    .from("contracts")
    .insert([{ user_id: userId, name, date, capex, opex, term, commission: commission || 0 }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function updateContract(userId, contractId, fields) {
  const { error } = await supabase
    .from("contracts")
    .update(fields)
    .eq("id", contractId)
    .eq("user_id", userId);
  if (error) throw error;
}

async function deleteContractDB(userId, contractId) {
  const { error } = await supabase
    .from("contracts")
    .delete()
    .eq("id", contractId)
    .eq("user_id", userId);
  if (error) throw error;
}

async function bulkInsertContracts(userId, rows) {
  const payload = rows.map(r => ({
    user_id: userId,
    name: r.name,
    date: r.date,
    capex: r.capex,
    opex: r.opex,
    term: r.term,
    commission: r.commission || 0,
  }));
  const { data, error } = await supabase.from("contracts").insert(payload).select();
  if (error) throw error;
  return data || [];
}

async function fetchPreferences(userId) {
  const { data, error } = await supabase
    .from("user_preferences")
    .select("data")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.data || {};
}

async function savePreferences(userId, prefs) {
  const { error } = await supabase
    .from("user_preferences")
    .upsert({ user_id: userId, data: prefs }, { onConflict: "user_id" });
  if (error) throw error;
}

async function checkIsAdmin(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (error) return false;
  return data?.is_admin === true;
}

async function fetchAllProfiles() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, is_admin, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

async function toggleAdminFlag(profileId, currentValue) {
  const { error } = await supabase
    .from("profiles")
    .update({ is_admin: !currentValue })
    .eq("id", profileId);
  if (error) throw error;
}

export {
  fetchContracts,
  fetchContractsForUser,
  insertContract,
  updateContract,
  deleteContractDB,
  bulkInsertContracts,
  fetchPreferences,
  savePreferences,
  checkIsAdmin,
  fetchAllProfiles,
  toggleAdminFlag,
};
