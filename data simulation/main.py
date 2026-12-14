from connection import connect

def executeSQL(connectione, cursore, querye):
    try:
        r = cursore.execute(querye)
        connectione.commit()
        return r
    except Exception as e:
        print("AAAGHHH:", e)
        connectione.rollback()
        return 1


if __name__ == '__main__':
    conn = connect()
    cur = conn.cursor()

    print(executeSQL(conn, cur, '''INSERT INTO users (email, password_hash, name, isadminesque) VALUES ('7460mai@royalnavymail.mod.uk', '$2b$12$jZIlo3pPn1iae6tUMsPJK.eTuekQUXCbHWVKHqwcuqcu.3uaoz8pq', 'Seaworthy Sam', 1);'''))

    # SQL to get event start and end dates
    # SQL statement to get rooms
    # For each room
    #   SQL statement to add multiple occupancy timestamps per room
