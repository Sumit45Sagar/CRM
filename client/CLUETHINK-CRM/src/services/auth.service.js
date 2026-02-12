// Mock Keycloak service - Replace with actual Keycloak integration
class AuthService {
  constructor() {
    this.token = localStorage.getItem('access_token')
    this.user = JSON.parse(localStorage.getItem('user') || 'null')
  }

  async init() {
    try {
      // In real scenario, initialize Keycloak here
      // For demo purposes, we'll use a mock token
      if (this.token) {
        return true
      }
      return false
    } catch (error) {
      console.error('Auth init failed:', error)
      return false
    }
  }

  async login() {
    try {
      // In real scenario, redirect to Keycloak login
      // For demo, we'll simulate login
      const mockToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
      const mockUser = {
        id: '123',
        name: 'John Doe',
        email: 'john@example.com'
      }

      localStorage.setItem('access_token', mockToken)
      localStorage.setItem('user', JSON.stringify(mockUser))
      this.token = mockToken
      this.user = mockUser

      return true
    } catch (error) {
      console.error('Login failed:', error)
      throw error
    }
  }

  async logout() {
    try {
      // In real scenario, call Keycloak logout
      localStorage.removeItem('access_token')
      localStorage.removeItem('user')
      this.token = null
      this.user = null
      return true
    } catch (error) {
      console.error('Logout failed:', error)
      throw error
    }
  }

  async getProfile() {
    try {
      // Return stored user or fetch from server
      return this.user
    } catch (error) {
      console.error('Get profile failed:', error)
      throw error
    }
  }

  getToken() {
    return this.token
  }

  isAuthenticated() {
    return !!this.token
  }
}

export default new AuthService()
