import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Alert, Image, Linking, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { getFirebaseIdToken } from "../firebase/auth";

const WORKER = "https://danat-media-worker.danatstores.workers.dev";
const APP_ID = "fitness-pro";

type Language = "en" | "ar" | "fr";
type Campaign = {
  id: string;
  title: Record<Language, string>;
  description: Record<Language, string>;
  mediaType: "image" | "video";
  mediaUrl: string;
  destinationUrl?: string;
  startsAt: string;
  endsAt: string;
  status: "active" | "paused";
};
type Draft = {
  titleEn: string; titleAr: string; titleFr: string;
  descriptionEn: string; descriptionAr: string; descriptionFr: string;
  destinationUrl: string; startDate: string; endDate: string;
  mediaUrl: string; mediaType: "image" | "video" | "";
};
const emptyDraft = (): Draft => ({
  titleEn: "", titleAr: "", titleFr: "",
  descriptionEn: "", descriptionAr: "", descriptionFr: "",
  destinationUrl: "", startDate: new Date().toISOString().slice(0, 10),
  endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  mediaUrl: "", mediaType: ""
});
const textFor = (language: Language, en: string, ar: string, fr: string) =>
  language === "ar" ? ar : language === "fr" ? fr : en;

export default function CampaignsScreen({
  language, isAdmin, onBack
}: {
  language: Language; isAdmin: boolean; onBack: () => void;
}) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const rtl = language === "ar";
  const locale = language === "ar" ? "ar" : language === "fr" ? "fr-FR" : "en-US";

  const showMessage = (title: string, message = "") => {
    if (Platform.OS === "web") setNotice(message ? title + ": " + message : title);
    else Alert.alert(title, message);
  };

  const deleteUnusedCampaignMedia = async (previous: Campaign[], next: Campaign[], token: string) => {
    const retained = new Set(next.map(campaign => campaign.mediaUrl));
    const removed = [...new Set(previous.map(campaign => campaign.mediaUrl)
      .filter(url => url && !retained.has(url)))];
    let failed = 0;
    for (const mediaUrl of removed) {
      try {
        const media = new URL(mediaUrl);
        const prefix = "/media/" + APP_ID + "/";
        if (media.origin !== WORKER || !media.pathname.startsWith(prefix)) {
          failed++;
          continue;
        }
        const objectKey = decodeURIComponent(media.pathname.slice(prefix.length));
        const response = await fetch(WORKER + "/v1/" + APP_ID + "/objects/" + encodeURIComponent(objectKey), {
          method: "DELETE",
          headers: { Authorization: "Bearer " + token }
        });
        if (!response.ok) failed++;
      } catch {
        failed++;
      }
    }
    return failed;
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      let url = WORKER + "/v1/" + APP_ID + "/campaigns";
      const headers: Record<string, string> = {};
      if (isAdmin) {
        url = WORKER + "/v1/" + APP_ID + "/admin/campaigns";
        headers.Authorization = "Bearer " + await getFirebaseIdToken();
      }
      const response = await fetch(url, { headers });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load advertisements");
      setCampaigns(Array.isArray(result.campaigns) ? result.campaigns : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { void load(); }, [load]);

  const setField = (key: keyof Draft, value: string) =>
    setDraft(current => ({ ...current, [key]: value }));

  const openNew = () => {
    setEditingId(null);
    setDraft(emptyDraft());
    setEditorOpen(true);
  };

  const openEdit = (campaign: Campaign) => {
    setEditingId(campaign.id);
    setDraft({
      titleEn: campaign.title.en, titleAr: campaign.title.ar, titleFr: campaign.title.fr,
      descriptionEn: campaign.description?.en || "", descriptionAr: campaign.description?.ar || "",
      descriptionFr: campaign.description?.fr || "", destinationUrl: campaign.destinationUrl ?? "",
      startDate: campaign.startsAt.slice(0, 10), endDate: campaign.endsAt.slice(0, 10),
      mediaUrl: campaign.mediaUrl, mediaType: campaign.mediaType
    });
    setEditorOpen(true);
  };

  const pickMedia = async () => {
    try {
      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], quality: 0.85, allowsEditing: false,
        videoMaxDuration: 60
      });
      if (pickerResult.canceled || !pickerResult.assets?.[0]) return;
      const asset = pickerResult.assets[0];
      const mime = (asset.mimeType || "").toLowerCase();
      const isImage = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime);
      const isVideo = ["video/mp4", "video/webm"].includes(mime);
      if (!isImage && !isVideo) {
        showMessage(textFor(language, "Unsupported media", "نوع الملف غير مدعوم", "Format non pris en charge"),
          textFor(language, "Choose JPEG, PNG, WebP, GIF, MP4 or WebM.", "اختر JPEG أو PNG أو WebP أو GIF أو MP4 أو WebM.", "Choisissez JPEG, PNG, WebP, GIF, MP4 ou WebM."));
        return;
      }
      const size = asset.fileSize || 0;
      const limit = isImage ? 8 * 1024 * 1024 : 100 * 1024 * 1024;
      if (size > limit) {
        showMessage(textFor(language, "File too large", "الملف كبير جداً", "Fichier trop volumineux"),
          isImage ? "Maximum image size: 8 MB." : "Maximum video size: 100 MB.");
        return;
      }
      setUploading(true);
      const token = await getFirebaseIdToken();
      const ext = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
      const key = "ads/" + (editingId || "campaign-" + Date.now()) + "-" + Date.now() + "." + ext;
      const fileResponse = await fetch(asset.uri);
      const blob = await fileResponse.blob();
      const upload = await fetch(WORKER + "/v1/" + APP_ID + "/objects/" + key, {
        method: "PUT",
        headers: { Authorization: "Bearer " + token, "Content-Type": mime },
        body: blob
      });
      const uploadResult = await upload.json();
      if (!upload.ok) throw new Error(uploadResult.error || "Media upload failed");
      setDraft(current => ({ ...current, mediaUrl: uploadResult.url, mediaType: isImage ? "image" : "video" }));
    } catch (e) {
      showMessage(textFor(language, "Upload failed", "فشل التحميل", "Échec du téléversement"),
        e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const saveCampaign = async () => {
    if (saving || uploading) {
      showMessage("Please wait", uploading ? "The media upload is still running." : "The campaign is already being saved.");
      return;
    }
    setNotice("Preparing campaign…");
    if (!draft.titleEn.trim() || !draft.titleAr.trim() || !draft.titleFr.trim()) {
      showMessage(textFor(language, "Missing titles", "العناوين ناقصة", "Titres manquants"),
        textFor(language, "Enter the campaign title in all three app languages.", "أدخل عنوان الحملة باللغات الثلاث.", "Saisissez le titre dans les trois langues de l’application."));
      return;
    }
    if (!draft.mediaUrl || !draft.mediaType) {
      showMessage(textFor(language, "Media required", "الصورة أو الفيديو مطلوب", "Média requis"));
      return;
    }
    let destinationUrl = "";
    if (draft.destinationUrl.trim()) {
      let destination: URL;
      try { destination = new URL(draft.destinationUrl.trim()); }
      catch { showMessage("Invalid link", "Enter a valid HTTPS advertiser link, or leave it empty."); return; }
      if (destination.protocol !== "https:") {
        showMessage("Invalid link", "Advertiser links must begin with https://.");
        return;
      }
      destinationUrl = destination.toString();
    }
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(draft.startDate) || !datePattern.test(draft.endDate) ||
        Number.isNaN(Date.parse(draft.startDate)) || Number.isNaN(Date.parse(draft.endDate)) ||
        draft.startDate > draft.endDate) {
      showMessage("Invalid dates", "Enter valid dates in YYYY-MM-DD format; the end date must not be earlier.");
      return;
    }

    const next: Campaign = {
      id: editingId || "campaign-" + Date.now(),
      title: { en: draft.titleEn.trim(), ar: draft.titleAr.trim(), fr: draft.titleFr.trim() },
      description: { en: draft.descriptionEn.trim(), ar: draft.descriptionAr.trim(), fr: draft.descriptionFr.trim() },
      mediaType: draft.mediaType as "image" | "video",
      mediaUrl: draft.mediaUrl,
      destinationUrl,
      startsAt: draft.startDate + "T00:00:00.000Z",
      endsAt: draft.endDate + "T23:59:59.999Z",
      status: "active"
    };
    const updated = editingId
      ? campaigns.map(c => c.id === editingId ? next : c)
      : [...campaigns, next];

    setSaving(true);
    try {
      const token = await getFirebaseIdToken();
      const response = await fetch(WORKER + "/v1/" + APP_ID + "/admin/campaigns", {
        method: "PUT",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ version: 1, campaigns: updated })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save campaign");
      const cleanupFailures = await deleteUnusedCampaignMedia(campaigns, updated, token);
      setCampaigns(updated);
      setNotice(cleanupFailures
        ? textFor(language, "Campaign saved, but some old media could not be deleted from R2.", "تم حفظ الحملة، لكن تعذّر حذف بعض الملفات القديمة من R2.", "Campagne enregistrée, mais certains anciens médias n’ont pas pu être supprimés de R2.")
        : textFor(language, "Campaign saved successfully.", "تم حفظ الحملة بنجاح.", "Campagne enregistrée avec succès."));
      setEditorOpen(false);
      setEditingId(null);
      setDraft(emptyDraft());
      await load();
    } catch (e) {
      showMessage(textFor(language, "Save failed", "فشل الحفظ", "Échec de l’enregistrement"),
        e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const updateCampaigns = async (updated: Campaign[]) => {
    setSaving(true);
    try {
      const token = await getFirebaseIdToken();
      const response = await fetch(WORKER + "/v1/" + APP_ID + "/admin/campaigns", {
        method: "PUT",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ version: 1, campaigns: updated })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update campaigns");
      const cleanupFailures = await deleteUnusedCampaignMedia(campaigns, updated, token);
      setCampaigns(updated);
      if (cleanupFailures) {
        showMessage("Campaign updated", "The campaign list was saved, but some unused media could not be deleted from R2.");
      } else if (campaigns.some(c => !updated.some(nextCampaign => nextCampaign.mediaUrl === c.mediaUrl))) {
        setNotice("Campaign updated and unused media deleted from R2.");
      }
    } catch (e) {
      showMessage("Error", e instanceof Error ? e.message : String(e));
    } finally { setSaving(false); }
  };

  const toggleCampaign = (campaign: Campaign) => {
    const updated = campaigns.map(c => c.id === campaign.id
      ? { ...c, status: c.status === "active" ? "paused" as const : "active" as const }
      : c);
    void updateCampaigns(updated);
  };

  const deleteCampaign = (campaign: Campaign) => {
    const remove = () => void updateCampaigns(campaigns.filter(c => c.id !== campaign.id));
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("Delete this campaign and delete its media from R2 if no other campaign uses it?")) remove();
    } else {
      Alert.alert("Delete campaign?", "Its media will also be deleted from R2 if no other campaign uses the same file.", [
        { text: textFor(language, "Cancel", "إلغاء", "Annuler"), style: "cancel" },
        { text: textFor(language, "Delete", "حذف", "Supprimer"), style: "destructive", onPress: remove }
      ]);
    }
  };

  const activeNow = useMemo(() => campaigns.filter(c => c.status === "active" &&
    Date.parse(c.startsAt) <= Date.now() && Date.parse(c.endsAt) >= Date.now()), [campaigns]);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.hero}>
        <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>‹ {textFor(language, "Dashboard", "الرئيسية", "Accueil")}</Text></Pressable>
        <Text style={styles.eyebrow}>DANAT / PARTNERS</Text>
        <Text style={[styles.heading, rtl && styles.rtl]}>{textFor(language, "Sponsored offers", "إعلانات الشركاء", "Offres sponsorisées")}</Text>
        <Text style={[styles.subheading, rtl && styles.rtl]}>{textFor(language, "Promotional offers from selected advertisers.", "عروض ترويجية من معلنين مختارين.", "Offres promotionnelles de partenaires sélectionnés.")}</Text>
      </View>

      {isAdmin && <View style={styles.adminPanel}>
        <View style={styles.row}>
          <Text style={styles.adminTitle}>{textFor(language, "Campaign manager", "إدارة الحملات", "Gestion des campagnes")}</Text>
          <Pressable onPress={openNew} style={styles.primaryButton}><Text style={styles.primaryText}>+ {textFor(language, "New", "جديد", "Nouveau")}</Text></Pressable>
        </View>
        <Text style={styles.small}>{campaigns.length} {textFor(language, "campaigns stored", "حملة محفوظة", "campagne(s) enregistrée(s))")} · {activeNow.length} {textFor(language, "currently live", "نشطة الآن", "actuellement active(s)")}</Text>
      </View>}

      {!editorOpen && notice ? <View accessibilityRole="alert" style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View> : null}

      {editorOpen && isAdmin && <View style={styles.editor}>
        <Text style={styles.adminTitle}>{editingId ? textFor(language, "Edit campaign", "تعديل الحملة", "Modifier la campagne") : textFor(language, "Create campaign", "إنشاء حملة", "Créer une campagne")}</Text>
        {notice ? <View accessibilityRole="alert" style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View> : null}
        <Text style={styles.fieldLabel}>Title — English</Text>
        <TextInput value={draft.titleEn} onChangeText={v=>setField("titleEn",v)} style={styles.input} placeholder="Campaign title"/>
        <Text style={styles.fieldLabel}>العنوان — العربية</Text>
        <TextInput value={draft.titleAr} onChangeText={v=>setField("titleAr",v)} style={[styles.input,styles.rtl]} placeholder="عنوان الحملة"/>
        <Text style={styles.fieldLabel}>Titre — Français</Text>
        <TextInput value={draft.titleFr} onChangeText={v=>setField("titleFr",v)} style={styles.input} placeholder="Titre de la campagne"/>
        <Text style={styles.fieldLabel}>{textFor(language, "Description (English)", "الوصف (الإنجليزية)", "Description (anglais)")}</Text>
        <TextInput value={draft.descriptionEn} onChangeText={v=>setField("descriptionEn",v)} style={styles.input} placeholder="Optional description"/>
        <Text style={styles.fieldLabel}>الوصف (العربية)</Text>
        <TextInput value={draft.descriptionAr} onChangeText={v=>setField("descriptionAr",v)} style={[styles.input,styles.rtl]} placeholder="وصف اختياري"/>
        <Text style={styles.fieldLabel}>Description (français)</Text>
        <TextInput value={draft.descriptionFr} onChangeText={v=>setField("descriptionFr",v)} style={styles.input} placeholder="Description facultative"/>
        <Text style={styles.fieldLabel}>{textFor(language, "Advertiser website (optional)", "موقع المعلن (اختياري)", "Site web de l’annonceur (facultatif)")}</Text>
        <TextInput value={draft.destinationUrl} onChangeText={v=>setField("destinationUrl",v)} style={styles.input} autoCapitalize="none" keyboardType="url" placeholder="https:// (optional)"/>
        <View style={styles.row}>
          <View style={styles.half}><Text style={styles.fieldLabel}>Start date (YYYY-MM-DD)</Text><TextInput value={draft.startDate} onChangeText={v=>setField("startDate",v)} style={styles.input} placeholder="2026-12-15"/></View>
          <View style={styles.half}><Text style={styles.fieldLabel}>End date (YYYY-MM-DD)</Text><TextInput value={draft.endDate} onChangeText={v=>setField("endDate",v)} style={styles.input} placeholder="2027-01-15"/></View>
        </View>
        <Pressable onPress={()=>void pickMedia()} disabled={uploading} style={styles.secondaryButton}>
          {uploading ? <ActivityIndicator color="#0A477E"/> : <Text style={styles.secondaryText}>{draft.mediaUrl ? textFor(language, "Replace image/video", "استبدال الصورة أو الفيديو", "Remplacer l’image/vidéo") : textFor(language, "Choose image/video and upload to R2", "اختر صورة أو فيديو وارفعه إلى R2", "Choisir une image/vidéo et téléverser vers R2")}</Text>}
        </Pressable>
        {draft.mediaUrl ? <Text style={styles.small}>{draft.mediaType?.toUpperCase()} attached</Text> : null}
        <View style={styles.row}>
          <Pressable onPress={()=>{setEditorOpen(false);setEditingId(null);}} style={styles.cancelButton}><Text style={styles.cancelText}>{textFor(language, "Cancel", "إلغاء", "Annuler")}</Text></Pressable>
          <Pressable onPress={()=>{setNotice("Save button clicked. Checking campaign details…");void saveCampaign();}} disabled={saving||uploading} style={[styles.primaryButton,(saving||uploading)&&styles.disabledButton]} accessibilityRole="button" accessibilityLabel={textFor(language, "Save campaign", "حفظ الحملة", "Enregistrer")}>{saving ? <ActivityIndicator color="#FFFFFF"/> : <Text style={styles.primaryText}>{textFor(language, "Save campaign", "حفظ الحملة", "Enregistrer")}</Text>}</Pressable>
        </View>
      </View>}

      {loading ? <ActivityIndicator size="large" color="#1686E8" style={{marginTop:24}}/> :
        error ? <View style={styles.empty}><Text style={styles.body}>{error}</Text><Pressable onPress={()=>void load()}><Text style={styles.link}>Retry</Text></Pressable></View> :
        campaigns.filter(c=>isAdmin || (c.status==="active" && Date.parse(c.startsAt)<=Date.now() && Date.parse(c.endsAt)>=Date.now())).length === 0
          ? <View style={styles.empty}><Text style={styles.emptyTitle}>{textFor(language, "No sponsored offers right now", "لا توجد عروض حالياً", "Aucune offre sponsorisée pour le moment")}</Text><Text style={styles.body}>{textFor(language, "Please check again later.", "يرجى العودة لاحقاً.", "Veuillez revenir plus tard.")}</Text></View>
          : campaigns.filter(c=>isAdmin || (c.status==="active" && Date.parse(c.startsAt)<=Date.now() && Date.parse(c.endsAt)>=Date.now())).map(c=><View key={c.id} style={styles.campaign}>
            {c.mediaType==="image" ? <Image source={{uri:c.mediaUrl}} style={styles.media} resizeMode="cover"/> :
              <Pressable onPress={()=>void Linking.openURL(c.mediaUrl)} style={[styles.media,styles.videoPlaceholder]}><Text style={styles.play}>▶</Text><Text style={styles.videoText}>VIDEO AD · OPEN VIDEO</Text></Pressable>}
            <View style={styles.campaignBody}>
              <View style={styles.row}><Text style={[styles.campaignTitle,rtl&&styles.rtl]}>{c.title[language]}</Text>{isAdmin&&<Text style={[styles.status,c.status==="active"?styles.live:styles.paused]}>{c.status.toUpperCase()}</Text>}</View>
              {c.description?.[language] ? <Text style={[styles.body,rtl&&styles.rtl]}>{c.description[language]}</Text> : null}
              <Text style={styles.small}>{new Date(c.startsAt).toLocaleDateString(locale)} — {new Date(c.endsAt).toLocaleDateString(locale)}</Text>
              {c.destinationUrl ? <Pressable onPress={()=>void Linking.openURL(c.destinationUrl!)} style={styles.visitButton}><Text style={styles.visitText}>{textFor(language, "Visit advertiser", "زيارة المعلن", "Visiter l’annonceur")} ↗</Text></Pressable> : null}
              {isAdmin && <View style={styles.adminActions}>
                <Pressable onPress={()=>openEdit(c)}><Text style={styles.link}>Edit</Text></Pressable>
                <Pressable onPress={()=>toggleCampaign(c)} disabled={saving}><Text style={styles.link}>{c.status==="active"?"Pause":"Activate"}</Text></Pressable>
                <Pressable onPress={()=>deleteCampaign(c)} disabled={saving}><Text style={styles.danger}>Delete</Text></Pressable>
              </View>}
            </View>
          </View>)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 18, paddingBottom: 40, gap: 14 },
  hero: { backgroundColor: "#092B50", borderRadius: 20, padding: 20, gap: 9 },
  back: { alignSelf: "flex-start", paddingVertical: 4 },
  backText: { color: "#FFD23F", fontWeight: "800" },
  eyebrow: { color: "#FFD23F", fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: 8 },
  heading: { color: "#FFFFFF", fontSize: 27, fontWeight: "900" },
  subheading: { color: "#E1EDF9", fontSize: 14, lineHeight: 21 },
  rtl: { textAlign: "right", writingDirection: "rtl" },
  adminPanel: { backgroundColor: "#EAF4FF", borderColor: "#C9DFF4", borderWidth: 1, padding: 14, borderRadius: 15, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  adminTitle: { color: "#092B50", fontWeight: "900", fontSize: 17, flex: 1 },
  small: { color: "#647A91", fontSize: 12 },
  notice: { backgroundColor: "#E8F5E9", borderColor: "#A5D6A7", borderWidth: 1, padding: 12, borderRadius: 10 },
  noticeText: { color: "#1B5E20", fontWeight: "700" },
  disabledButton: { opacity: 0.65 },
  editor: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#C9DFF4", padding: 15, borderRadius: 16, gap: 8 },
  fieldLabel: { color: "#254563", fontSize: 12, fontWeight: "800", marginTop: 4 },
  input: { backgroundColor: "#F5F9FD", borderWidth: 1, borderColor: "#D5E2EF", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 10, color: "#102E4D", minWidth: 0 },
  half: { flex: 1, minWidth: 0 },
  primaryButton: { backgroundColor: "#0875D1", paddingHorizontal: 15, paddingVertical: 11, borderRadius: 10, alignItems: "center" },
  primaryText: { color: "#FFFFFF", fontWeight: "900" },
  secondaryButton: { borderWidth: 1, borderColor: "#1686E8", borderRadius: 10, padding: 13, alignItems: "center", backgroundColor: "#EFF7FF" },
  secondaryText: { color: "#0A477E", fontWeight: "800", textAlign: "center" },
  cancelButton: { backgroundColor: "#E9EFF5", paddingHorizontal: 15, paddingVertical: 11, borderRadius: 10 },
  cancelText: { color: "#334B63", fontWeight: "800" },
  empty: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 24, alignItems: "center", gap: 8 },
  emptyTitle: { color: "#102E4D", fontSize: 17, fontWeight: "900", textAlign: "center" },
  body: { color: "#526B85", fontSize: 13, lineHeight: 19 },
  link: { color: "#0875D1", fontWeight: "900", paddingVertical: 5 },
  danger: { color: "#B42318", fontWeight: "900", paddingVertical: 5 },
  campaign: { backgroundColor: "#FFFFFF", borderRadius: 17, overflow: "hidden", borderWidth: 1, borderColor: "#D7E7F8" },
  media: { width: "100%", height: 205, backgroundColor: "#E5EDF5" },
  videoPlaceholder: { alignItems: "center", justifyContent: "center", gap: 8 },
  play: { color: "#0875D1", fontSize: 36 },
  videoText: { color: "#31516F", fontSize: 11, fontWeight: "900" },
  campaignBody: { padding: 15, gap: 9 },
  campaignTitle: { color: "#092B50", fontSize: 18, fontWeight: "900", flex: 1 },
  status: { fontSize: 10, fontWeight: "900", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 20, overflow: "hidden" },
  live: { color: "#087443", backgroundColor: "#DFF7E9" },
  paused: { color: "#8A4B08", backgroundColor: "#FFF0D5" },
  visitButton: { backgroundColor: "#FFD23F", borderRadius: 10, padding: 12, alignItems: "center" },
  visitText: { color: "#092B50", fontWeight: "900" },
  adminActions: { flexDirection: "row", justifyContent: "space-around", borderTopWidth: 1, borderTopColor: "#E4EDF5", paddingTop: 8 }
});
