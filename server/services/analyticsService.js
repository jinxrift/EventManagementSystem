const mongoose = require('mongoose');
const Event = require('../models/Event');
const Ticket = require('../models/Ticket');

async function getOrganizerAnalytics(organizerId) {
  const creatorObjectId = new mongoose.Types.ObjectId(organizerId);
  const events = await Event.find({
    createdBy: creatorObjectId,
    status: { $ne: 'removed' },
  })
    .sort({ date: 1 })
    .lean();

  const eventIds = events.map((ev) => ev._id);

  const ticketStats = eventIds.length
    ? await Ticket.aggregate([
        { $match: { event: { $in: eventIds } } },
        {
          $group: {
            _id: { event: '$event', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ])
    : [];

  const statsMap = new Map();
  for (const row of ticketStats) {
    const key = String(row._id.event);
    if (!statsMap.has(key)) {
      statsMap.set(key, { active: 0, used: 0, cancelled: 0 });
    }
    statsMap.get(key)[row._id.status] = row.count;
  }

  const now = new Date();
  let totalCapacity = 0;
  let totalRegistrations = 0;
  let totalCheckedIn = 0;
  let upcomingEvents = 0;
  let pastEvents = 0;
  let cancelledEvents = 0;

  const categoryMap = new Map();

  const eventPerformance = events.map((ev) => {
    const counts = statsMap.get(String(ev._id)) || { active: 0, used: 0, cancelled: 0 };
    const ticketValidCount = counts.active + counts.used;
    const registered = Math.max(ev.attendees?.length || 0, ticketValidCount);
    const checkedIn = counts.used;
    const pending = Math.max(0, registered - checkedIn);
    const capacity = ev.capacity || 0;
    const isCancelled = ev.status === 'cancelled';
    const isPast = new Date(ev.date) < now;

    if (isCancelled) {
      cancelledEvents += 1;
    } else if (isPast) {
      pastEvents += 1;
    } else {
      upcomingEvents += 1;
    }

    if (!isCancelled) {
      totalCapacity += capacity;
      totalRegistrations += registered;
      totalCheckedIn += checkedIn;
    }

    const cat = ev.category || 'Other';
    if (!categoryMap.has(cat)) {
      categoryMap.set(cat, { category: cat, events: 0, registrations: 0, checkedIn: 0 });
    }
    const catEntry = categoryMap.get(cat);
    catEntry.events += 1;
    catEntry.registrations += registered;
    catEntry.checkedIn += checkedIn;

    const capacityUtilization = capacity > 0 ? Math.round((registered / capacity) * 100) : 0;
    const attendanceRate = registered > 0 ? Math.round((checkedIn / registered) * 100) : 0;

    return {
      _id: ev._id,
      title: ev.title,
      date: ev.date,
      location: ev.location,
      category: cat,
      status: ev.status || 'published',
      isPast,
      capacity,
      registered,
      checkedIn,
      pending,
      cancelledTickets: counts.cancelled,
      capacityUtilization,
      attendanceRate,
      averageRating: ev.averageRating || 0,
      reviewCount: ev.reviewCount || 0,
    };
  });

  const activeEvents = eventPerformance.filter((e) => e.status !== 'cancelled');
  const upcomingPerformance = activeEvents.filter((e) => !e.isPast);
  const pastPerformance = activeEvents.filter((e) => e.isPast);

  const attendancePercentage =
    totalRegistrations > 0 ? Math.round((totalCheckedIn / totalRegistrations) * 100) : 0;
  const capacityUtilization =
    totalCapacity > 0 ? Math.round((totalRegistrations / totalCapacity) * 100) : 0;

  return {
    summary: {
      totalEvents: events.length,
      upcomingEvents,
      pastEvents,
      cancelledEvents,
      totalCapacity,
      totalRegistrations,
      totalCheckedIn,
      pendingCheckIns: Math.max(0, totalRegistrations - totalCheckedIn),
      attendancePercentage,
      capacityUtilization,
    },
    upcomingSummary: {
      count: upcomingPerformance.length,
      registrations: upcomingPerformance.reduce((sum, e) => sum + e.registered, 0),
      capacity: upcomingPerformance.reduce((sum, e) => sum + e.capacity, 0),
    },
    pastSummary: {
      count: pastPerformance.length,
      registrations: pastPerformance.reduce((sum, e) => sum + e.registered, 0),
      checkedIn: pastPerformance.reduce((sum, e) => sum + e.checkedIn, 0),
      attendancePercentage: (() => {
        const reg = pastPerformance.reduce((sum, e) => sum + e.registered, 0);
        const chk = pastPerformance.reduce((sum, e) => sum + e.checkedIn, 0);
        return reg > 0 ? Math.round((chk / reg) * 100) : 0;
      })(),
    },
    categoryBreakdown: Array.from(categoryMap.values()).sort((a, b) => b.registrations - a.registrations),
    events: eventPerformance,
  };
}

module.exports = { getOrganizerAnalytics };
