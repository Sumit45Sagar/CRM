import AuthService from './auth.service'

const API_BASE_URL = 'http://localhost:4000/api'

class EntityService {
  async makeRequest(method, endpoint, data = null) {
    const token = AuthService.getToken()

    const headers = {
      'Content-Type': 'application/json',
      ...(token && { 'Authorization': `Bearer ${token}` })
    }

    const config = {
      method,
      headers
    }

    if (data && (method === 'POST' || method === 'PATCH')) {
      config.body = JSON.stringify(data)
    }

    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, config)

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.message || `HTTP ${response.status}`)
      }

      return await response.json()
    } catch (error) {
      console.error(`API Error [${method} ${endpoint}]:`, error)
      throw error
    }
  }

  async list(entityName) {
    return this.makeRequest('GET', `/entities/${entityName}`)
  }

  async get(entityName, id) {
    return this.makeRequest('GET', `/entities/${entityName}/${id}`)
  }

  async create(entityName, data) {
    return this.makeRequest('POST', `/entities/${entityName}`, data)
  }

  async update(entityName, id, data) {
    return this.makeRequest('PATCH', `/entities/${entityName}/${id}`, data)
  }

  async delete(entityName, id) {
    return this.makeRequest('DELETE', `/entities/${entityName}/${id}`)
  }
}

export default new EntityService()
