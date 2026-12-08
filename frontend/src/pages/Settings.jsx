import React, { useState, useEffect, useContext } from 'react';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import toast from 'react-hot-toast';
import { FaCog, FaSpinner, FaSave } from 'react-icons/fa';

const Settings = () => {
  const { user, setUser } = useContext(AuthContext);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    state: '',
    district: '',
    farmSize: '',
    soilType: '',
    preferredLanguage: 'en',
  });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const { data } = await api.get('/auth/profile');
        setFormData({
          name: data.name || '',
          email: data.email || '',
          phone: data.phone || '',
          state: data.state || '',
          district: data.district || '',
          farmSize: data.farmSize !== undefined && data.farmSize !== null ? String(data.farmSize) : '',
          soilType: data.soilType || '',
          preferredLanguage: data.preferredLanguage || 'en',
        });
      } catch (error) {
        toast.error(error.response?.data?.message || 'Failed to load profile');
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        state: formData.state,
        district: formData.district,
        soilType: formData.soilType,
        preferredLanguage: formData.preferredLanguage,
        farmSize: formData.farmSize === '' ? null : Number(formData.farmSize),
      };

      const { data } = await api.put('/auth/profile', payload);
      const updatedUser = { ...user, ...data };
      localStorage.setItem('userInfo', JSON.stringify(updatedUser));
      setUser(updatedUser);
      toast.success('Profile updated successfully!');
    } catch (error) {
      const msg = error.response?.data?.message || error.response?.data?.errors?.[0]?.msg || 'Failed to update profile';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <FaSpinner className="animate-spin text-3xl text-green-600" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <FaCog className="text-3xl text-green-600" />
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-800">Profile Settings</h1>
          <p className="text-gray-500 text-sm">Manage your account and farm location details</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="glass-card p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input type="text" name="name" required className="input-field py-2" value={formData.name} onChange={handleChange} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input type="email" name="email" required className="input-field py-2" value={formData.email} onChange={handleChange} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input type="text" name="phone" className="input-field py-2" value={formData.phone} onChange={handleChange} placeholder="+91 98765 43210" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Preferred Language</label>
            <select name="preferredLanguage" className="input-field py-2" value={formData.preferredLanguage} onChange={handleChange}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">State</label>
            <input type="text" name="state" className="input-field py-2" value={formData.state} onChange={handleChange} placeholder="e.g., Bihar" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">District / City</label>
            <input type="text" name="district" className="input-field py-2" value={formData.district} onChange={handleChange} placeholder="e.g., Patna" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Farm Size (Acres)</label>
            <input type="number" min="0" step="0.1" name="farmSize" className="input-field py-2" value={formData.farmSize} onChange={handleChange} placeholder="e.g., 5" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Primary Soil Type</label>
            <select name="soilType" className="input-field py-2" value={formData.soilType} onChange={handleChange}>
              <option value="">Select Soil Type</option>
              <option value="Loamy">Loamy</option>
              <option value="Clay">Clay</option>
              <option value="Sandy">Sandy</option>
              <option value="Black">Black</option>
              <option value="Alluvial">Alluvial</option>
              <option value="Red">Red</option>
            </select>
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2 px-6 py-2.5">
            {saving ? <><FaSpinner className="animate-spin" /> Saving...</> : <><FaSave /> Save Changes</>}
          </button>
        </div>
      </form>
    </div>
  );
};

export default Settings;
