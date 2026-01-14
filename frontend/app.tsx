import React, { useState, useEffect } from 'react';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Calendar, Users, AlertTriangle, TrendingUp, Clock, Package, ChevronRight, RefreshCw, Download, Filter } from 'lucide-react';

const EventBookingDashboard = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedOrg, setSelectedOrg] = useState('tech-conference');
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Mock data - in real app, fetch from API
  const organizations = [
    { id: 'tech-conference', name: 'Tech Conference Inc', slug: 'tech-conference' },
    { id: 'community-events', name: 'Community Events Co', slug: 'community-events' },
    { id: 'global-workshops', name: 'Global Workshops', slug: 'global-workshops' }
  ];

  const mockMetrics = {
    totalEvents: 156,
    activeUsers: 1243,
    resourceUtilization: 78,
    conflictCount: 12
  };

  const doubleBookedUsers = [
    {
      userId: '1',
      fullName: 'Sarah Johnson',
      email: 'sarah@techconf.com',
      organizationName: 'Tech Conference Inc',
      conflictCount: 3,
      totalOverlapHours: 4.5,
      conflicts: [
        {
          event1: { id: 'e1', title: 'AI Workshop', start: '2026-01-20T10:00:00Z', end: '2026-01-20T12:00:00Z' },
          event2: { id: 'e2', title: 'Machine Learning Session', start: '2026-01-20T11:00:00Z', end: '2026-01-20T13:00:00Z' },
          overlapHours: 1.0
        }
      ]
    },
    {
      userId: '2',
      fullName: 'Michael Chen',
      email: 'michael@techconf.com',
      organizationName: 'Tech Conference Inc',
      conflictCount: 2,
      totalOverlapHours: 3.0,
      conflicts: []
    }
  ];

  const resourceViolations = [
    {
      resourceId: 'r1',
      resourceName: 'Main Conference Room',
      violationType: 'EXCLUSIVE_DOUBLE_BOOKED',
      violatingEvents: [
        { eventId: 'e1', eventTitle: 'Keynote Speech', startTime: '2026-01-20T09:00:00Z' },
        { eventId: 'e2', eventTitle: 'Panel Discussion', startTime: '2026-01-20T09:30:00Z' }
      ]
    }
  ];

  const resourceUtilization = [
    { resourceName: 'Conference Room A', totalHours: 124, utilizationPercentage: 85, category: 'HIGH_USAGE', peakConcurrentUsage: 1 },
    { resourceName: 'Projector Set 1', totalHours: 89, utilizationPercentage: 62, category: 'MODERATE', peakConcurrentUsage: 2 },
    { resourceName: 'Sound System', totalHours: 156, utilizationPercentage: 92, category: 'HIGH_USAGE', peakConcurrentUsage: 3 },
    { resourceName: 'Workshop Room B', totalHours: 45, utilizationPercentage: 31, category: 'UNDERUTILIZED', peakConcurrentUsage: 1 },
    { resourceName: 'Meeting Room C', totalHours: 8, utilizationPercentage: 12, category: 'UNDERUTILIZED', peakConcurrentUsage: 1 }
  ];

  const utilizationChartData = resourceUtilization.map(r => ({
    name: r.resourceName.split(' ')[0],
    hours: r.totalHours,
    utilization: r.utilizationPercentage
  }));

  const categoryData = [
    { name: 'High Usage', value: resourceUtilization.filter(r => r.category === 'HIGH_USAGE').length, color: '#22c55e' },
    { name: 'Moderate', value: resourceUtilization.filter(r => r.category === 'MODERATE').length, color: '#eab308' },
    { name: 'Underutilized', value: resourceUtilization.filter(r => r.category === 'UNDERUTILIZED').length, color: '#ef4444' }
  ];

  const handleRefresh = () => {
    setLoading(true);
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setLoading(false), 1000);
  };

  const MetricCard = ({ icon: Icon, title, value, subtitle, trend, color = 'blue' }) => (
    <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <div className={`p-2 rounded-lg bg-${color}-50`}>
              <Icon className={`w-5 h-5 text-${color}-600`} />
            </div>
            <span className="text-sm font-medium text-gray-600">{title}</span>
          </div>
          <div className="text-3xl font-bold text-gray-900 mb-1">{value}</div>
          {subtitle && <div className="text-sm text-gray-500">{subtitle}</div>}
        </div>
        {trend && (
          <div className={`flex items-center gap-1 px-2 py-1 rounded-full ${
            trend > 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}>
            <TrendingUp className="w-4 h-4" />
            <span className="text-xs font-medium">{Math.abs(trend)}%</span>
          </div>
        )}
      </div>
    </div>
  );

  const TabButton = ({ id, label, icon: Icon }) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
        activeTab === id
          ? 'bg-blue-600 text-white shadow-sm'
          : 'text-gray-600 hover:bg-gray-100'
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Event Management System</h1>
              <p className="text-sm text-gray-600 mt-1">Multi-tenant booking platform with advanced analytics</p>
            </div>
            <div className="flex items-center gap-3">
              <select
                value={selectedOrg}
                onChange={(e) => setSelectedOrg(e.target.value)}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {organizations.map(org => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
              <button
                onClick={handleRefresh}
                disabled={loading}
                className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Navigation Tabs */}
        <div className="flex gap-2 mb-8 overflow-x-auto pb-2">
          <TabButton id="overview" label="Overview" icon={TrendingUp} />
          <TabButton id="conflicts" label="Conflicts" icon={AlertTriangle} />
          <TabButton id="resources" label="Resources" icon={Package} />
          <TabButton id="violations" label="Violations" icon={AlertTriangle} />
        </div>

        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <MetricCard
                icon={Calendar}
                title="Total Events"
                value={mockMetrics.totalEvents}
                subtitle="32 upcoming"
                trend={12}
                color="blue"
              />
              <MetricCard
                icon={Users}
                title="Active Users"
                value={mockMetrics.activeUsers.toLocaleString()}
                subtitle="89% attendance rate"
                trend={8}
                color="green"
              />
              <MetricCard
                icon={Package}
                title="Resource Utilization"
                value={`${mockMetrics.resourceUtilization}%`}
                subtitle="15 resources tracked"
                trend={-3}
                color="purple"
              />
              <MetricCard
                icon={AlertTriangle}
                title="Active Conflicts"
                value={mockMetrics.conflictCount}
                subtitle="Requires attention"
                color="red"
              />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Resource Usage Trends</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={utilizationChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                    />
                    <Legend />
                    <Bar dataKey="hours" fill="#3b82f6" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="utilization" fill="#22c55e" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Utilization Categories</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, value }) => `${name}: ${value}`}
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Conflicts Tab */}
        {activeTab === 'conflicts' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-gray-100">
              <div className="p-6 border-b border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">Double-Booked Users</h2>
                    <p className="text-sm text-gray-600 mt-1">Users with overlapping event registrations</p>
                  </div>
                  <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
                    <Download className="w-4 h-4" />
                    Export Report
                  </button>
                </div>
              </div>
              <div className="divide-y divide-gray-100">
                {doubleBookedUsers.map(user => (
                  <div key={user.userId} className="p-6 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-semibold">
                            {user.fullName.split(' ').map(n => n[0]).join('')}
                          </div>
                          <div>
                            <h3 className="font-semibold text-gray-900">{user.fullName}</h3>
                            <p className="text-sm text-gray-600">{user.email}</p>
                          </div>
                        </div>
                        <div className="mt-4 grid grid-cols-3 gap-4">
                          <div>
                            <span className="text-xs text-gray-500">Organization</span>
                            <p className="text-sm font-medium text-gray-900">{user.organizationName}</p>
                          </div>
                          <div>
                            <span className="text-xs text-gray-500">Conflicts</span>
                            <p className="text-sm font-medium text-red-600">{user.conflictCount}</p>
                          </div>
                          <div>
                            <span className="text-xs text-gray-500">Overlap Hours</span>
                            <p className="text-sm font-medium text-gray-900">{user.totalOverlapHours}h</p>
                          </div>
                        </div>
                        {user.conflicts.length > 0 && (
                          <div className="mt-4 p-3 bg-red-50 rounded-lg border border-red-100">
                            <p className="text-sm font-medium text-red-900 mb-2">Conflict Details:</p>
                            {user.conflicts.map((conflict, idx) => (
                              <div key={idx} className="text-xs text-red-700 space-y-1">
                                <div>• {conflict.event1.title} vs {conflict.event2.title}</div>
                                <div className="pl-3 text-red-600">Overlap: {conflict.overlapHours} hours</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <button className="text-blue-600 hover:text-blue-700">
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Resources Tab */}
        {activeTab === 'resources' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-gray-100">
              <div className="p-6 border-b border-gray-200">
                <h2 className="text-xl font-semibold text-gray-900">Resource Utilization Report</h2>
                <p className="text-sm text-gray-600 mt-1">Comprehensive analysis of resource allocation and usage</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Resource</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total Hours</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Utilization</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Peak Usage</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {resourceUtilization.map((resource, idx) => (
                      <tr key={idx} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <Package className="w-5 h-5 text-gray-400 mr-3" />
                            <div className="text-sm font-medium text-gray-900">{resource.resourceName}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{resource.totalHours}h</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-gray-200 rounded-full h-2 w-24">
                              <div
                                className={`h-2 rounded-full ${
                                  resource.utilizationPercentage >= 70 ? 'bg-green-500' :
                                  resource.utilizationPercentage >= 40 ? 'bg-yellow-500' : 'bg-red-500'
                                }`}
                                style={{ width: `${resource.utilizationPercentage}%` }}
                              />
                            </div>
                            <span className="text-sm font-medium text-gray-700">{resource.utilizationPercentage}%</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{resource.peakConcurrentUsage}x</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                            resource.category === 'HIGH_USAGE' ? 'bg-green-100 text-green-800' :
                            resource.category === 'MODERATE' ? 'bg-yellow-100 text-yellow-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {resource.category.replace('_', ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Violations Tab */}
        {activeTab === 'violations' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-gray-100">
              <div className="p-6 border-b border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">Resource Constraint Violations</h2>
                    <p className="text-sm text-gray-600 mt-1">Events that violate resource allocation rules</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">
                      <Filter className="w-4 h-4" />
                      Filter
                    </button>
                  </div>
                </div>
              </div>
              <div className="divide-y divide-gray-100">
                {resourceViolations.map((violation, idx) => (
                  <div key={idx} className="p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-red-100 rounded-lg">
                        <AlertTriangle className="w-6 h-6 text-red-600" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-semibold text-gray-900">{violation.resourceName}</h3>
                          <span className="px-3 py-1 bg-red-100 text-red-800 text-xs font-medium rounded-full">
                            {violation.violationType.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-sm text-gray-600 mb-3">Resource ID: {violation.resourceId}</p>
                        <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                          <p className="text-xs font-medium text-gray-700 uppercase">Conflicting Events:</p>
                          {violation.violatingEvents.map((event, eventIdx) => (
                            <div key={eventIdx} className="flex items-center justify-between text-sm">
                              <span className="text-gray-900">{event.eventTitle}</span>
                              <span className="text-gray-500">{new Date(event.startTime).toLocaleDateString()}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EventBookingDashboard;