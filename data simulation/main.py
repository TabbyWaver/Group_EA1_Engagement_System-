from connection import connect

cur = None

def executeSQL(query):
    if not cur:
        return 2
    try:
        return cur.execute(query)
    except:
        return 1


if __name__ == '__main__':
    conn = connect()
    cur = conn.cursor()

    print(executeSQL('SELECT 1 AS ok;'))

    # SQL to get event start and end dates
    # SQL statement to get rooms
    # For each room
    #   SQL statement to add multiple occupancy timestamps per room