import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Save,
  Loader2,
  Upload,
  User,
  Gem,
  Sparkles,
  AlertCircle,
  Mic,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { api, AestheticStyleOption, MetalAlloyOption } from '../../services/api';

interface EditCustomOrderModalProps {
  request: any | null;
  onClose: () => void;
  onSaved: (updatedRequest: any) => void;
}

export const EditCustomOrderModal: React.FC<EditCustomOrderModalProps> = ({
  request,
  onClose,
  onSaved,
}) => {
  const [categories, setCategories] = useState<any[]>([]);
  const [metalAlloys, setMetalAlloys] = useState<MetalAlloyOption[]>([]);
  const [aestheticStyles, setAestheticStyles] = useState<AestheticStyleOption[]>([]);

  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [neededByDate, setNeededByDate] = useState('');
  const [budgetRange, setBudgetRange] = useState('');

  const [categoryId, setCategoryId] = useState<string>('');
  const [metalAlloyId, setMetalAlloyId] = useState<string>('');
  const [aestheticStyleId, setAestheticStyleId] = useState<string>('');
  const [ringSize, setRingSize] = useState('');
  const [ringSizeStandard, setRingSizeStandard] = useState('in_hk');
  const [targetWeightGrams, setTargetWeightGrams] = useState('');
  const [isMetalOnly, setIsMetalOnly] = useState(false);
  const [gemstonePreferenceOpen, setGemstonePreferenceOpen] = useState(false);

  const [engravingText, setEngravingText] = useState('');
  const [engravingFont, setEngravingFont] = useState('');
  const [engravingPlacement, setEngravingPlacement] = useState('');
  const [description, setDescription] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');

  const [newReferenceImage, setNewReferenceImage] = useState<File | null>(null);
  const [newSketches, setNewSketches] = useState<File[]>([]);

  // Voice Note Recording / Upload State
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [voiceAudioBlob, setVoiceAudioBlob] = useState<Blob | null>(null);
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string>('');
  const [uploadedAudioFile, setUploadedAudioFile] = useState<File | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopRecordingCleanup = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors on unmount
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setIsRecording(false);
  };

  useEffect(() => {
    if (!request) return;
    setContactName(request.contact_name || '');
    setContactPhone(request.contact_phone || '');
    setContactEmail(request.contact_email || '');
    setNeededByDate(request.needed_by_date || '');
    setBudgetRange(request.budget_range || '');

    setCategoryId(request.category ? String(request.category) : '');
    setMetalAlloyId(request.metal_alloy ? String(request.metal_alloy) : '');
    setAestheticStyleId(request.aesthetic_style ? String(request.aesthetic_style) : '');
    setRingSize(request.ring_size || '');
    setRingSizeStandard((request.ring_size_standard || 'in_hk').toLowerCase());
    setTargetWeightGrams(
      request.target_weight_grams !== null && request.target_weight_grams !== undefined
        ? String(request.target_weight_grams)
        : ''
    );
    setIsMetalOnly(Boolean(request.is_metal_only));
    setGemstonePreferenceOpen(Boolean(request.gemstone_preference_open));

    setEngravingText(request.engraving_text || '');
    setEngravingFont(request.engraving_font || '');
    setEngravingPlacement(request.engraving_placement || '');
    setDescription(request.description || '');
    setSpecialInstructions(request.special_instructions || '');
    setNewReferenceImage(null);
    setNewSketches([]);
    setVoiceAudioBlob(null);
    setVoiceAudioUrl('');
    setUploadedAudioFile(null);
    setRecordingSeconds(0);
    setError(null);

    return () => {
      stopRecordingCleanup();
    };
  }, [request]);

  useEffect(() => {
    if (!request) return;
    let active = true;
    const loadOptions = async () => {
      try {
        const [cats, metals, styles] = await Promise.all([
          api.getCategories(true).catch(() => []),
          api.getMetalAlloys().catch(() => []),
          api.getAestheticStyles().catch(() => []),
        ]);
        if (!active) return;
        setCategories(Array.isArray(cats) ? cats : []);
        setMetalAlloys(Array.isArray(metals) ? metals : []);
        setAestheticStyles(Array.isArray(styles) ? styles : []);
      } catch {
        // Non-blocking fallback if dropdown options fail
      }
    };
    loadOptions();
    return () => {
      active = false;
    };
  }, [request]);

  if (!request) return null;

  const startRecording = async () => {
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const mediaRecorder = new MediaRecorder(stream);
        mediaRecorderRef.current = mediaRecorder;
        audioChunksRef.current = [];

        mediaRecorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        mediaRecorder.onstop = () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          if (voiceAudioUrl) URL.revokeObjectURL(voiceAudioUrl);
          setVoiceAudioBlob(audioBlob);
          setVoiceAudioUrl(URL.createObjectURL(audioBlob));
          setUploadedAudioFile(null);
          stream.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        };

        mediaRecorder.start(200);
        setIsRecording(true);
        setRecordingSeconds(0);
        timerIntervalRef.current = setInterval(() => {
          setRecordingSeconds((prev) => prev + 1);
        }, 1000);
      } else {
        setError('Voice recording is not supported in this browser.');
      }
    } catch {
      setError('Unable to access microphone. Please check browser permissions.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }
  };

  const clearVoiceNote = () => {
    if (voiceAudioUrl) URL.revokeObjectURL(voiceAudioUrl);
    setVoiceAudioBlob(null);
    setVoiceAudioUrl('');
    setUploadedAudioFile(null);
    setRecordingSeconds(0);
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (voiceAudioUrl) URL.revokeObjectURL(voiceAudioUrl);
      setUploadedAudioFile(file);
      setVoiceAudioBlob(file);
      setVoiceAudioUrl(URL.createObjectURL(file));
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRecording) {
      stopRecording();
      setError('Recording stopped. Please review your voice note and click Save Changes again.');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const hasFiles =
        Boolean(newReferenceImage) || newSketches.length > 0 || Boolean(voiceAudioBlob);

      let payload: FormData | Record<string, any>;
      if (hasFiles) {
        const fd = new FormData();
        fd.append('contact_name', contactName.trim());
        fd.append('contact_phone', contactPhone.trim());
        fd.append('contact_email', contactEmail.trim());
        if (neededByDate) fd.append('needed_by_date', neededByDate);
        fd.append('budget_range', budgetRange.trim());

        if (categoryId) fd.append('category', categoryId);
        if (metalAlloyId) fd.append('metal_alloy', metalAlloyId);
        if (aestheticStyleId) fd.append('aesthetic_style', aestheticStyleId);

        fd.append('ring_size', ringSize.trim());
        fd.append('ring_size_standard', ringSizeStandard);
        if (targetWeightGrams) fd.append('target_weight_grams', targetWeightGrams);
        fd.append('is_metal_only', String(isMetalOnly));
        fd.append('gemstone_preference_open', String(gemstonePreferenceOpen));

        fd.append('engraving_text', engravingText.trim());
        fd.append('engraving_font', engravingFont.trim());
        fd.append('engraving_placement', engravingPlacement.trim());
        fd.append('description', description.trim());
        fd.append('special_instructions', specialInstructions.trim());

        if (newReferenceImage) {
          fd.append('reference_image', newReferenceImage);
        }
        newSketches.forEach((file) => fd.append('images', file));
        if (voiceAudioBlob) {
          fd.append(
            'voice_recording',
            voiceAudioBlob,
            uploadedAudioFile ? uploadedAudioFile.name : 'customer_voice_note.webm'
          );
        }
        payload = fd;
      } else {
        payload = {
          contact_name: contactName.trim(),
          contact_phone: contactPhone.trim(),
          contact_email: contactEmail.trim(),
          needed_by_date: neededByDate || null,
          budget_range: budgetRange.trim(),
          category: categoryId ? Number(categoryId) : null,
          metal_alloy: metalAlloyId ? Number(metalAlloyId) : null,
          aesthetic_style: aestheticStyleId ? Number(aestheticStyleId) : null,
          ring_size: ringSize.trim(),
          ring_size_standard: ringSizeStandard,
          target_weight_grams: targetWeightGrams ? Number(targetWeightGrams) : null,
          is_metal_only: isMetalOnly,
          gemstone_preference_open: gemstonePreferenceOpen,
          engraving_text: engravingText.trim(),
          engraving_font: engravingFont.trim(),
          engraving_placement: engravingPlacement.trim(),
          description: description.trim(),
          special_instructions: specialInstructions.trim(),
        };
      }

      const updated = await api.updateClientCustomRequest(request.id, payload);
      onSaved(updated);
    } catch (err: any) {
      setError(
        err?.message ||
          'Could not save changes. This order may already be accepted or locked.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const existingVoiceUrl = request.voice_recording_url || request.voice_recording || '';
  const hasCategoryOption = categories.some((c) => String(c.id) === categoryId);
  const hasMetalOption = metalAlloys.some((m) => String(m.id) === metalAlloyId);
  const hasStyleOption = aestheticStyles.some((s) => String(s.id) === aestheticStyleId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white border border-[#E8D7B7] rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1330] text-[#F5E7A3] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h2 className="font-serif text-lg font-bold tracking-wide">
                Edit Custom Order #{request.id}
              </h2>
              <p className="text-[11px] text-[#E8D7B7]/80 font-mono">
                Editable until admin/client accept &amp; finalize the order price
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopRecordingCleanup();
              onClose();
            }}
            className="p-2 rounded-xl hover:bg-white/10 text-[#F5E7A3] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6 text-xs">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Order & Contact Information */}
          <div className="space-y-3 p-4 rounded-2xl bg-[#FCFAF7] border border-[#E8D7B7]">
            <h3 className="font-serif text-sm font-bold text-[#0B1330] flex items-center gap-2">
              <User className="w-4 h-4 text-[#B88732]" />
              Order &amp; Contact Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Contact Name
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Target Completion Date
                </label>
                <input
                  type="date"
                  value={neededByDate}
                  onChange={(e) => setNeededByDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Budget / Production Tier
                </label>
                <input
                  type="text"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                  placeholder="e.g. Standard, Premium, ₹15,000 - ₹25,000"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Design Specifications */}
          <div className="space-y-3 p-4 rounded-2xl bg-[#FCFAF7] border border-[#E8D7B7]">
            <h3 className="font-serif text-sm font-bold text-[#0B1330] flex items-center gap-2">
              <Gem className="w-4 h-4 text-[#B88732]" />
              Design &amp; Order Specifications
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Category
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="">Select Category</option>
                  {categoryId && !hasCategoryOption && request.category_name && (
                    <option value={categoryId}>{request.category_name}</option>
                  )}
                  {categories.map((cat: any) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Metal Alloy
                </label>
                <select
                  value={metalAlloyId}
                  onChange={(e) => setMetalAlloyId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="">Select Metal Alloy</option>
                  {metalAlloyId && !hasMetalOption && request.metal_alloy_name && (
                    <option value={metalAlloyId}>{request.metal_alloy_name}</option>
                  )}
                  {metalAlloys.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Aesthetic Style
                </label>
                <select
                  value={aestheticStyleId}
                  onChange={(e) => setAestheticStyleId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="">Select Style</option>
                  {aestheticStyleId && !hasStyleOption && request.aesthetic_style_name && (
                    <option value={aestheticStyleId}>{request.aesthetic_style_name}</option>
                  )}
                  {aestheticStyles.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Ring Size
                </label>
                <input
                  type="text"
                  value={ringSize}
                  onChange={(e) => setRingSize(e.target.value)}
                  placeholder="e.g. 14 or 7.5"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Size Standard
                </label>
                <select
                  value={ringSizeStandard}
                  onChange={(e) => setRingSizeStandard(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="in_hk">Indian / HK</option>
                  <option value="us">US</option>
                  <option value="uk">UK</option>
                  <option value="eu">EU</option>
                  <option value="mm">Diameter (mm)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Target Weight (grams)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={targetWeightGrams}
                  onChange={(e) => setTargetWeightGrams(e.target.value)}
                  placeholder="e.g. 5.5"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#0B1330] font-semibold">
                <input
                  type="checkbox"
                  checked={isMetalOnly}
                  onChange={(e) => setIsMetalOnly(e.target.checked)}
                  className="accent-[#D4AF37] w-4 h-4"
                />
                <span>Solid Metal Only (No Gemstones)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#0B1330] font-semibold">
                <input
                  type="checkbox"
                  checked={gemstonePreferenceOpen}
                  onChange={(e) => setGemstonePreferenceOpen(e.target.checked)}
                  className="accent-[#D4AF37] w-4 h-4"
                />
                <span>Let Designer Decide Stone Layout</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Engraving Text
                </label>
                <input
                  type="text"
                  value={engravingText}
                  onChange={(e) => setEngravingText(e.target.value)}
                  placeholder="Optional text"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Engraving Font
                </label>
                <input
                  type="text"
                  value={engravingFont}
                  onChange={(e) => setEngravingFont(e.target.value)}
                  placeholder="e.g. Script, Serif"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Engraving Placement
                </label>
                <input
                  type="text"
                  value={engravingPlacement}
                  onChange={(e) => setEngravingPlacement(e.target.value)}
                  placeholder="e.g. Inside Shank"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                Design Brief / Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your design changes or requirements..."
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                Special Instructions
              </label>
              <textarea
                rows={2}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Any special notes for our CAD team..."
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-[#0B1330] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {/* Voice Note Recording / Upload */}
            <div className="p-3.5 rounded-2xl bg-white border border-[#E8D7B7] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#0B1330] font-bold">
                  <Volume2 className="w-4 h-4 text-[#B88732]" />
                  <span>Voice Note Instructions</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FCFAF7] border border-[#E8D7B7] hover:border-[#D4AF37] text-[#0B1330] font-bold cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5 text-[#B88732]" />
                    <span>Upload Recording</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={handleAudioUpload}
                    />
                  </label>
                  {isRecording ? (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer animate-pulse"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop ({formatTimer(recordingSeconds)})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0B1330] text-[#F5E7A3] hover:brightness-110 font-bold cursor-pointer transition-all"
                    >
                      <Mic className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>{existingVoiceUrl || voiceAudioUrl ? 'Re-Record Voice' : 'Record Voice'}</span>
                    </button>
                  )}
                </div>
              </div>

              {voiceAudioUrl ? (
                <div className="flex items-center gap-2 pt-1">
                  <audio controls src={voiceAudioUrl} className="w-full h-8 accent-[#D4AF37]" />
                  <button
                    type="button"
                    onClick={clearVoiceNote}
                    title="Remove new recording"
                    className="p-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : existingVoiceUrl ? (
                <div className="space-y-1 pt-1">
                  <span className="text-[10px] font-mono text-[#5A6679] uppercase">
                    Current Saved Voice Note
                  </span>
                  <audio controls src={existingVoiceUrl} className="w-full h-8 accent-[#D4AF37]" />
                </div>
              ) : (
                <p className="text-[11px] text-[#5A6679]">
                  Record live voice instructions or upload an audio file (optional).
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Replace Reference Photo (Optional)
                </label>
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-dashed border-[#D4AF37] cursor-pointer hover:bg-[#FFF9EE] transition-colors">
                  <Upload className="w-4 h-4 text-[#B88732]" />
                  <span className="truncate text-[#0B1330]">
                    {newReferenceImage ? newReferenceImage.name : 'Choose new reference image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setNewReferenceImage(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#9A6A1A] uppercase font-bold mb-1">
                  Add More Sketches / Files (Optional)
                </label>
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-dashed border-[#D4AF37] cursor-pointer hover:bg-[#FFF9EE] transition-colors">
                  <Upload className="w-4 h-4 text-[#B88732]" />
                  <span className="truncate text-[#0B1330]">
                    {newSketches.length > 0
                      ? `${newSketches.length} file(s) selected`
                      : 'Upload additional sketches'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.stl,.obj,.3dm,.step,.iges,.pdf"
                    className="hidden"
                    onChange={(e) => setNewSketches(Array.from(e.target.files || []))}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E8D7B7]">
            <button
              type="button"
              onClick={() => {
                stopRecordingCleanup();
                onClose();
              }}
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl border border-[#E8D7B7] bg-white text-[#0B1330] font-bold hover:bg-[#FCFAF7] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="btn-gold-luxury px-6 py-2.5 rounded-xl font-bold uppercase tracking-wider flex items-center gap-2 shadow-md cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0B1330]" />
              ) : (
                <Save className="w-4 h-4 text-[#0B1330]" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
