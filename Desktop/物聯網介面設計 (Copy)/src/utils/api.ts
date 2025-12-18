import { projectId, publicAnonKey } from './supabase/info';

const API_BASE_URL = `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd`;

interface DeviceData {
  id?: string;
  title: string;
  value: string;
  timestamp: string;
  unit?: string;
  deviceData?: any;
}

// Test server connection
export async function testConnection(): Promise<boolean> {
  try {
    console.log('Testing server connection...');
    console.log('API_BASE_URL:', API_BASE_URL);
    
    const response = await fetch(`${API_BASE_URL}/health`, {
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      console.error(`Health check failed! status: ${response.status}`);
      return false;
    }

    const data = await response.json();
    console.log('Health check response:', data);
    return data.status === 'ok';
  } catch (error) {
    console.error('Connection test failed:', error);
    return false;
  }
}

// Fetch all devices
export async function fetchDevices(): Promise<DeviceData[]> {
  try {
    // Get current user from localStorage
    const currentUserStr = localStorage.getItem('currentUser');
    const currentUser = currentUserStr ? JSON.parse(currentUserStr) : null;
    
    if (!currentUser) {
      // Silently return empty array if no user logged in
      return [];
    }

    const url = `${API_BASE_URL}/devices?username=${encodeURIComponent(currentUser.username)}`;
    console.log('Fetching devices from:', url);

    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      console.error(`HTTP error! status: ${response.status}`);
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log('Devices response:', data);
    
    if (!data.success) {
      console.error('Failed to fetch devices:', data.error);
      return [];
    }

    return data.devices || [];
  } catch (error) {
    console.error('Error fetching devices from database:', error);
    console.error('API_BASE_URL:', API_BASE_URL);
    console.error('publicAnonKey:', publicAnonKey ? 'Set' : 'Not set');
    return [];
  }
}

// Create a new device
export async function createDevice(deviceData: DeviceData): Promise<DeviceData | null> {
  try {
    // Get current user from localStorage
    const currentUserStr = localStorage.getItem('currentUser');
    const currentUser = currentUserStr ? JSON.parse(currentUserStr) : null;
    
    if (!currentUser) {
      console.error('No user logged in');
      return null;
    }

    // Add owner information to device data
    const deviceWithOwner = {
      ...deviceData,
      owner: currentUser.username
    };

    const response = await fetch(`${API_BASE_URL}/devices`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(deviceWithOwner),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to create device:', data.error);
      return null;
    }

    return data.device;
  } catch (error) {
    console.error('Error creating device in database:', error);
    return null;
  }
}

// Update device
export async function updateDevice(id: string, updateData: Partial<DeviceData>): Promise<DeviceData | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/devices/${id}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updateData),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to update device:', data.error);
      return null;
    }

    return data.device;
  } catch (error) {
    console.error('Error updating device in database:', error);
    return null;
  }
}

// Delete device
export async function deleteDevice(id: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/devices/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to delete device:', data.error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error deleting device from database:', error);
    return false;
  }
}

// Update device value (for sensor data updates)
export async function updateDeviceValue(id: string, value: string, timestamp?: string): Promise<DeviceData | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/devices/${id}/value`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value, timestamp }),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to update device value:', data.error);
      return null;
    }

    return data.device;
  } catch (error) {
    console.error('Error updating device value in database:', error);
    return null;
  }
}

// Get device history with optional date range
export async function fetchDeviceHistory(
  deviceId: string, 
  startDate?: string, 
  endDate?: string
): Promise<any[]> {
  try {
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    
    const url = `${API_BASE_URL}/devices/${deviceId}/history${params.toString() ? '?' + params.toString() : ''}`;
    
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to fetch device history:', data.error);
      return [];
    }

    return data.history || [];
  } catch (error) {
    console.error('Error fetching device history from database:', error);
    return [];
  }
}

// Send MQTT data to server
export async function sendMQTTData(deviceSN: string, value: number, unit?: string, timestamp?: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/mqtt/ingest`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ deviceSN, value, unit, timestamp }),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to ingest MQTT data:', data.error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error sending MQTT data to server:', error);
    return false;
  }
}

// ===== Role Management API Functions =====

interface Role {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  createdAt: string;
}

// Fetch all roles
export async function fetchRoles(): Promise<Role[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/roles`, {
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      console.error(`HTTP error! status: ${response.status}`);
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to fetch roles:', data.error);
      return [];
    }

    return data.roles || [];
  } catch (error) {
    console.error('Error fetching roles from database:', error);
    return [];
  }
}

// Create a new role
export async function createRole(roleData: Role): Promise<Role | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/roles`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(roleData),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to create role:', data.error);
      return null;
    }

    return data.role;
  } catch (error) {
    console.error('Error creating role in database:', error);
    return null;
  }
}

// Update role
export async function updateRole(id: string, updateData: Partial<Role>): Promise<Role | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/roles/${id}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updateData),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to update role:', data.error);
      return null;
    }

    return data.role;
  } catch (error) {
    console.error('Error updating role in database:', error);
    return null;
  }
}

// Delete role
export async function deleteRole(id: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/roles/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to delete role:', data.error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error deleting role from database:', error);
    return false;
  }
}

// Alert Rules API

export async function fetchAlertRules(): Promise<any[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/alerts`, {
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      console.error('Failed to fetch alert rules');
      return [];
    }

    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error('Error fetching alert rules:', error);
    return [];
  }
}

export async function createAlertRule(ruleData: any): Promise<any | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/alerts`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(ruleData),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to create alert rule:', data.error);
      return null;
    }

    return data.data;
  } catch (error) {
    console.error('Error creating alert rule:', error);
    return null;
  }
}

export async function updateAlertRule(id: string, updateData: any): Promise<any | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/alerts/${id}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updateData),
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to update alert rule:', data.error);
      return null;
    }

    return data.data;
  } catch (error) {
    console.error('Error updating alert rule:', error);
    return null;
  }
}

export async function deleteAlertRule(id: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/alerts/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
      },
    });

    const data = await response.json();
    
    if (!data.success) {
      console.error('Failed to delete alert rule:', data.error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error deleting alert rule:', error);
    return false;
  }
}