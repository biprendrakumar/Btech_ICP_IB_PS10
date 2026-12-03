import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function submitReport(payload) {
  const response = await api.post('/reports', payload);
  return unwrap(response.data);
}

export async function blockUser(payload) {
  const response = await api.post('/blocks', payload);
  return unwrap(response.data);
}

const safetyService = {
  submitReport,
  blockUser,
};

export default safetyService;
